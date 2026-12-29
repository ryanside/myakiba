import { afterEach, expect, test } from "bun:test";
import { appStyles } from "./app-styles";

afterEach(() => {
  document.body.innerHTML = "";
  delete document.documentElement.dataset.fullFonts;
});

const settled = async (promise: Promise<void> | undefined) =>
  Promise.race([Promise.resolve(promise).then(() => true), Bun.sleep(5).then(() => false)]);

test("a page that came with all its styles does not wait", () => {
  expect(appStyles()).toBeUndefined();
});

const PAGE = `
  <style data-first-letters></style>
  <link rel="stylesheet" data-first-styles>
  <link rel="stylesheet" disabled data-app>
  <link rel="stylesheet" data-page>`;
const sheets = () =>
  Array.from(document.querySelectorAll("link"), (link) =>
    link.getAttributeNames().find((name) => name.startsWith("data-")),
  );
const answer = (type: "load" | "error") =>
  document.querySelector("link[data-app]")?.dispatchEvent(new Event(type));

test("the held stylesheet loads once, a page waits for it, and it takes over from the first ones", async () => {
  document.body.innerHTML = PAGE;
  const first = appStyles();
  expect(document.querySelector("link[disabled]")).toBeNull();
  expect(appStyles()).toBe(first);
  expect(await settled(first)).toBe(false);
  expect(sheets()).toEqual(["data-first-styles", "data-app", "data-page"]);

  answer("load");
  expect(await settled(first)).toBe(true);
  expect(appStyles()).toBeUndefined();
  await Bun.sleep(5);
  expect(sheets()).toEqual(["data-app", "data-page"]);
  expect(document.documentElement.dataset.fullFonts).toBe("");
  expect(document.querySelector("style")).toBeNull();
});

test("a stylesheet that does not come fails the wait, and the next one asks for it again", async () => {
  document.body.innerHTML = PAGE;
  const waiting = appStyles();
  answer("error");
  expect(await Promise.resolve(waiting).catch(() => "failed")).toBe("failed");
  expect(sheets()).toEqual(["data-first-styles", "data-app", "data-page"]);
  expect(document.querySelector("style")).not.toBeNull();

  const again = appStyles();
  expect(again).toBeDefined();
  answer("load");
  expect(await settled(again)).toBe(true);
  await Bun.sleep(5);
  expect(sheets()).toEqual(["data-app", "data-page"]);
});

test("a stylesheet that fails does not end the wait for another still on its way", async () => {
  document.body.innerHTML = `
    <link rel="stylesheet" disabled data-late>
    <link rel="stylesheet" disabled data-app>`;
  const waiting = Promise.resolve(appStyles()).catch(() => {});
  answer("error");
  expect(await settled(waiting)).toBe(false);

  document.querySelector("link[data-late]")?.dispatchEvent(new Event("load"));
  expect(await settled(waiting)).toBe(true);
});
