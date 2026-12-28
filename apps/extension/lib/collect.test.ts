import { afterEach, describe, expect, test } from "bun:test";
import vm from "node:vm";
import { Panic, Result } from "better-result";
import { itemId } from "../test/fake-browser";
import {
  armCollector,
  pageAnswerCodec,
  pictureAnswerCodec,
  readAnswer,
  serializeDefect,
  runArmed,
  stopCollector,
} from "./collect";
import type { CollectRequest, CollectedPage } from "./collect";
import { CollectorAnswerInvalid } from "./errors/collector-answer-invalid";
import { MfcPageFetchFailed } from "./errors/mfc-page-fetch-failed";
import { PictureFetchFailed } from "./errors/picture-fetch-failed";
import { PictureRejected } from "./errors/picture-rejected";
import { PictureTimedOut } from "./errors/picture-timed-out";

const REQUEST: CollectRequest = { kind: "page", mode: "fetch", mfcItemId: itemId(1) };

afterEach(() => {
  globalThis.myakibaCollectRequest = undefined;
  globalThis.myakibaCollectAbort = undefined;
});

describe("the functions injected into the MFC tab", () => {
  test("run from their source text alone, as the browser injects them", () => {
    const tab = vm.createContext({ AbortController });
    vm.runInContext(`(${armCollector.toString()})(${JSON.stringify(REQUEST)})`, tab);
    const armed = vm.runInContext("myakibaCollectAbort.signal.aborted", tab);
    vm.runInContext(`(${stopCollector.toString()})()`, tab);

    expect(vm.runInContext("myakibaCollectRequest", tab)).toEqual(REQUEST);
    expect([armed, vm.runInContext("myakibaCollectAbort.signal.aborted", tab)]).toEqual([
      false,
      true,
    ]);
  });

  test("a stop that lands before the collector runs still aborts its fetch", async () => {
    armCollector(REQUEST);
    stopCollector();

    expect(await runArmed(async (_request, signal) => signal.aborted)).toBe(true);
  });

  test("a stop that lands while the collector runs aborts its fetch", async () => {
    armCollector(REQUEST);
    const running = runArmed(
      (_request, signal) =>
        new Promise<boolean>((resolve) => {
          signal.addEventListener("abort", () => resolve(true));
        }),
    );
    stopCollector();

    expect(await running).toBe(true);
  });
});

describe("the collector's answer", () => {
  const TAB_ID = 7;
  const PAGE: CollectedPage = {
    status: 200,
    cfMitigated: null,
    retryAfter: "5",
    html: "<html></html>",
  };
  const injected = <Answer>(answer: Answer) => ({ result: structuredClone(answer) });

  test("a page goes through intact", async () => {
    const answer = pageAnswerCodec.serializeUnsafe(Result.ok(PAGE));
    const read = await readAnswer(pageAnswerCodec, injected(answer), TAB_ID, "page");

    expect(read.isOk() && read.value).toEqual(PAGE);
  });

  test("a failed fetch in the tab goes through as that failure, with only its safe fields", async () => {
    const failure = new MfcPageFetchFailed({
      mfcItemId: itemId(1),
      cause: { name: "TypeError", message: "Failed to fetch" },
    });
    const answer = pageAnswerCodec.serializeUnsafe(Result.err(failure));
    const read = await readAnswer(pageAnswerCodec, injected(answer), TAB_ID, "page");

    expect(answer).toEqual({
      status: "error",
      error: {
        _tag: "MfcPageFetchFailed",
        mfcItemId: itemId(1),
        cause: { name: "TypeError", message: "Failed to fetch" },
      },
    });
    expect(read.isErr() && MfcPageFetchFailed.is(read.error) && read.error).toMatchObject({
      mfcItemId: 1,
      cause: { name: "TypeError", message: "Failed to fetch" },
    });
  });

  test.each([
    ["a page from a collector without the envelope", PAGE],
    ["an envelope whose page lacks its html", { status: "ok", value: { ...PAGE, html: 1 } }],
    ["an error the codec does not know", { status: "error", error: { _tag: "Other" } }],
    ["no answer, as from a script that failed in the tab", undefined],
  ])("%s is an invalid answer from that tab", async (_name, answer) => {
    const read = await readAnswer(pageAnswerCodec, injected(answer), TAB_ID, "page");

    expect(read.isErr() && CollectorAnswerInvalid.is(read.error) && read.error).toMatchObject({
      tabId: TAB_ID,
      kind: "page",
    });
  });

  test("a defect the collector reported panics with its name, message and stack", async () => {
    const answer = serializeDefect(new TypeError("toBase64 is not a function"));
    const read = readAnswer(pictureAnswerCodec, injected(answer), TAB_ID, "gated-picture");

    await expect(read).rejects.toBeInstanceOf(Panic);
    await expect(read).rejects.toMatchObject({
      message:
        "The collector's gated-picture run in tab 7 hit a defect: TypeError: toBase64 is not a function",
      stack: expect.stringContaining("Caused by: TypeError: toBase64 is not a function"),
    });
  });

  test("no frame at all is an invalid answer", async () => {
    const read = await readAnswer(pageAnswerCodec, undefined, TAB_ID, "page");

    expect(read.isErr() && CollectorAnswerInvalid.is(read.error)).toBe(true);
  });

  test.each([
    ["a picture", { base64: "AQID", contentType: "image/jpeg" }],
    ["no picture", null],
  ])("%s goes through intact", async (_name, picture) => {
    const answer = pictureAnswerCodec.serializeUnsafe(Result.ok(picture));
    const read = await readAnswer(pictureAnswerCodec, injected(answer), TAB_ID, "public-picture");

    expect(read.isOk() && read.value).toEqual(picture);
  });

  test.each([
    ["a rejected picture", new PictureRejected({ reason: "too_large", status: 200, bytes: 11 })],
    [
      "a failed picture fetch",
      new PictureFetchFailed({ cause: { name: "TypeError", message: "Failed to fetch" } }),
    ],
    ["a picture that timed out", new PictureTimedOut({ timeoutMs: 20_000 })],
  ])("%s goes through as its tag and message only", async (_name, failure) => {
    const summary = { _tag: failure._tag, message: failure.message };
    const answer = pictureAnswerCodec.serializeUnsafe(Result.err(failure));
    const read = await readAnswer(pictureAnswerCodec, injected(answer), TAB_ID, "gated-picture");

    expect(answer).toEqual({ status: "error", error: summary });
    expect(read.isErr() && read.error).toEqual(summary);
  });

  test.each([
    ["a picture from a collector without the envelope", { base64: "AQID" }],
    [
      "a picture failure the codec does not know",
      { status: "error", error: { _tag: "PictureBlurry", message: "blurry" } },
    ],
    [
      "a page failure in a picture answer",
      {
        status: "error",
        error: { _tag: "MfcPageFetchFailed", mfcItemId: 1, cause: { name: "E", message: "m" } },
      },
    ],
  ])("%s is an invalid answer from that tab", async (_name, answer) => {
    const read = await readAnswer(pictureAnswerCodec, injected(answer), TAB_ID, "public-picture");

    expect(read.isErr() && CollectorAnswerInvalid.is(read.error) && read.error).toMatchObject({
      tabId: TAB_ID,
      kind: "public-picture",
    });
  });
});
