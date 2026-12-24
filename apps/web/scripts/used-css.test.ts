import { expect, test } from "bun:test";
import { pageOfCode, pageOfMarkup, usedCss } from "./used-css";

const MARKUP = `<html class="dark"><div class="card md:w-[5.75rem] [&amp;&gt;span:last-child]:truncate" data-open="yes" style="color:var(--ink)"><p>hi</p><span></span></div>`;
const first = (css: string) =>
  usedCss(css, pageOfMarkup(MARKUP), { readers: MARKUP, atRest: true });

test.each([
  [".card{color:red}", "a class the markup has"],
  ["p,html{margin:0}", "a rule for elements"],
  [".dark .card{color:white}", "a rule under the theme's class"],
  [".card:not(.missing, .other){color:red}", "a class the rule excludes"],
  [":is(.missing,.card)>p{color:red}", "one of the choices in brackets"],
  [".card:has(>p):before{color:red}", "a step that asks what is inside"],
  [".card[data-open=yes],.card[data-open^=y]{color:red}", "an attribute the markup has"],
  [
    String.raw`@media (width>=768px){.md\:w-\[5\.75rem\]{width:5.75rem}}`,
    "an escaped class in a media query",
  ],
  [
    String.raw`.\[\&\>span\:last-child\]\:truncate>span:last-child{overflow:hidden}`,
    "a class the markup writes with entities",
  ],
  ['.card{content:"}"}', "a brace in a string"],
  [".card{background:url(data:image/png;base64,AA);color:red}", "a semicolon in an address"],
  ["@layer base,utilities;", "the order of the layers"],
  [
    ".card{animation:fade 1s}@keyframes fade{from{opacity:0}to{opacity:1}}",
    "an animation a kept rule names",
  ],
  ["html{--ink:red}", "a variable the markup reads"],
  ["html{--a:red;--b:var(--a)}p{color:var(--b)}", "a variable that another one reads"],
])("keeps %s, %s", (css) => {
  expect(first(css)).toBe(css);
});

test.each([
  [".missing{color:red}", "a class the markup lacks"],
  [".card.missing{color:red}", "a selector that needs a missing class too"],
  ["p.card{color:red}", "classes and an element that no one element has together"],
  [":where(.missing>p){color:red}", "a missing class in brackets"],
  [".card[data-open=no]{color:red}", "an attribute with another value"],
  [".card:hover{color:red}", "a rule for the pointer"],
  ["::placeholder{color:red}", "a part of a field the markup lacks"],
  ["@media print{p{color:red}}", "a rule for print"],
  ["@media (width>=1px){.missing{color:red}}", "a query that nothing is left in"],
  ["@keyframes spin{to{rotate:1turn}}", "an animation nothing names"],
  ["html{--unread:red}", "a variable nothing reads"],
  ["html{--a:red;--b:var(--a)}", "variables that only unread ones read"],
  ['@font-face{font-family:"Inter";src:url(/inter.woff2)}', "a font, which would load early"],
  ["/* .card{color:red} */", "a comment"],
])("drops %s, %s", (css) => {
  expect(first(css)).toBe("");
});

test("drops from a list only the selectors that nothing matches", () => {
  expect(first(".missing,.card{color:red}")).toBe(".card{color:red}");
});

test("a page that code draws can have every class the code spells out, in every state", () => {
  const code = 'const box = ["card", open && "md:flex w-full"]; read("--ink")';
  const css = String.raw`.card:hover{color:red}p.md\:flex{display:flex}.card{--ink:red}`;
  expect(usedCss(`${css}.missing{color:red}`, pageOfCode(code), { readers: code })).toBe(css);
});
