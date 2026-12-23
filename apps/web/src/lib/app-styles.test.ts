import { afterEach, expect, test } from "bun:test";
import { createMemoryHistory } from "@tanstack/react-router";
import { appStyles, leaveWithAppStyles } from "./app-styles";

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

test("a reader who leaves the homepage early goes once the styles are there", async () => {
  document.body.innerHTML = '<template id="app-styles"><link></template>';
  const history = createMemoryHistory({ initialEntries: ["/"] });
  leaveWithAppStyles(history);

  history.push("/#faq");
  await Bun.sleep(5);
  expect(history.location.href).toBe("/#faq");

  history.push("/login");
  await Bun.sleep(5);
  expect(history.location.pathname).toBe("/");
  document.querySelector("link")?.dispatchEvent(new Event("load"));
  await Bun.sleep(5);
  expect(history.location.pathname).toBe("/login");
});
