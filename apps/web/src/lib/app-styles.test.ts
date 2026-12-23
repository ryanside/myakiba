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

test("the held stylesheet loads once, before the page's own, and a page waits for it", async () => {
  document.body.innerHTML =
    '<style id="shelf-letters"></style><template id="app-styles"><link data-app></template><link data-page>';
  const first = appStyles();
  const links = [...document.querySelectorAll("link")];
  expect(links.map((link) => "app" in link.dataset)).toEqual([true, false]);
  expect(appStyles()).toBe(first);
  expect(await settled(first)).toBe(false);
  expect(document.documentElement.dataset.fullFonts).toBeUndefined();
  expect(document.querySelector("#shelf-letters")).not.toBeNull();

  links[0]?.dispatchEvent(new Event("load"));
  expect(await settled(first)).toBe(true);
  expect(appStyles()).toBeUndefined();
  await Bun.sleep(5);
  expect(document.documentElement.dataset.fullFonts).toBe("");
  expect(document.querySelector("#shelf-letters")).toBeNull();
});

test("a stylesheet that does not come holds nothing up", async () => {
  document.body.innerHTML = '<template id="app-styles"><link></template>';
  const waiting = appStyles();
  document.querySelector("link")?.dispatchEvent(new Event("error"));
  expect(await settled(waiting)).toBe(true);
});
