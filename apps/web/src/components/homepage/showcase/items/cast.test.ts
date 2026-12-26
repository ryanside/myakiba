import { afterAll, afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import type * as CastFile from "./cast";

const models = await Bun.file(new URL("cast.bin", import.meta.url)).arrayBuffer();
const realFetch = globalThis.fetch;
const realDecode = Object.getOwnPropertyDescriptor(globalThis, "createImageBitmap");

let visits = 0;
/** The file as a page that was just opened has it, with nothing loaded yet. */
const openPage = (): Promise<typeof CastFile> => import(`./cast.ts?visit=${(visits += 1)}`);

/** Answers the figures' file with each of `answers` in turn, and the last one from then on. */
function answerModels(...answers: (() => Response)[]) {
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL) => {
      if (!String(input).includes("cast.bin")) return new Response("picture");
      const answer = answers.length > 1 ? answers.shift() : answers[0];
      if (!answer) throw new Error("No answer is set");
      return answer();
    },
    { preconnect: realFetch.preconnect },
  );
}
const file = () => new Response(models);
const busy = () => new Response("Bad gateway", { status: 502 });
const offline = () => {
  throw new TypeError("Failed to fetch");
};

// The next try comes at once.
await mock.module("@/lib/pause", () => ({ pause: async () => {} }));
const logged = spyOn(console, "error");

beforeEach(() => {
  logged.mockReset().mockImplementation(() => {});
  Object.defineProperty(globalThis, "createImageBitmap", {
    configurable: true,
    value: async () => ({}),
  });
});
afterAll(() => logged.mockRestore());
afterEach(() => {
  globalThis.fetch = realFetch;
  if (realDecode) Object.defineProperty(globalThis, "createImageBitmap", realDecode);
  else Reflect.deleteProperty(globalThis, "createImageBitmap");
});

test("the figures are asked for again after an HTTP error", async () => {
  answerModels(busy, file);
  const { loadCast } = await openPage();
  const cast = await loadCast();
  expect(cast.figure.parts.length).toBeGreaterThan(0);
});

test("a canvas that opens after a lost connection gets the figures", async () => {
  answerModels(offline);
  const { loadCast } = await openPage();
  await Promise.allSettled([loadCast()]);

  answerModels(file);
  const cast = await loadCast();
  expect(cast.figure.parts.length).toBeGreaterThan(0);
});

test("the figures come after four HTTP errors in a row", async () => {
  answerModels(busy, busy, busy, busy, file);
  const { loadCast } = await openPage();
  const cast = await loadCast();
  expect(cast.figure.parts.length).toBeGreaterThan(0);
});

test("the figures are asked for again after a download that broke off late", async () => {
  let time = 0;
  const clock = spyOn(performance, "now").mockImplementation(() => time);
  answerModels(() => {
    time = 6000;
    return offline();
  }, file);
  const { loadCast } = await openPage();
  const cast = await loadCast();
  clock.mockRestore();
  expect(cast.figure.parts.length).toBeGreaterThan(0);
});

test.each([
  ["HTTP errors", busy],
  ["lost connections", offline],
])("%s without end leave a canvas its other items", async (_, answer) => {
  answerModels(answer);
  const { loadCast } = await openPage();
  const cast = await loadCast();
  expect([cast.figure, cast.plush, cast.mecha].map(({ parts }) => parts)).toEqual([[], [], []]);
  expect(logged).toHaveBeenCalledTimes(1);
});
