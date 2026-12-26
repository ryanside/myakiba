import { afterEach, expect, test } from "bun:test";

const css = await Bun.file(new URL("header.css", import.meta.url)).text();

afterEach(() => {
  delete document.documentElement.dataset.reduceMotion;
  document.head.replaceChildren();
  document.body.replaceChildren();
});

const drawHeader = () => {
  document.head.innerHTML = `<style>${css}</style>`;
  document.body.innerHTML = `
    <div class="home-nav" data-at="top">
      <div class="home-nav-bar"><div class="home-nav-start"></div><div class="home-nav-end"></div></div>
    </div>`;
  return ["bar", "start", "end"].map((part) => {
    const element = document.querySelector(`.home-nav-${part}`);
    return element ? getComputedStyle(element).transition : undefined;
  });
};

test("the header does not slide when motion is reduced", () => {
  for (const slide of drawHeader()) expect(slide).toStartWith("transform");
  document.documentElement.dataset.reduceMotion = "";
  expect(drawHeader()).toEqual(["none", "none", "none"]);
});
