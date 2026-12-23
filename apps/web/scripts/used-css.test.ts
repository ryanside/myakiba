import { expect, test } from "bun:test";
import { usedCss } from "./used-css";

const MARKUP = `<html class="dark"><div class="card md:w-[5.75rem] [&amp;&gt;span:last-child]:truncate"><p>hi</p></div>`;

test.each([
  [".card{color:red}", "a class the markup has"],
  ["p,html{margin:0}", "a rule for elements"],
  [".dark .card{color:white}", "a rule under the theme's class"],
  [".missing,.card{color:red}", "a list with one selector that matches"],
  [".card:not(.missing, .other){color:red}", "a class the rule excludes"],
  [
    String.raw`@media (width>=768px){.md\:w-\[5\.75rem\]{width:5.75rem}}`,
    "an escaped class in a media query",
  ],
  [
    String.raw`.\[\&\>span\:last-child\]\:truncate>span:last-child{overflow:hidden}`,
    "a class the markup writes with entities",
  ],
  ['.card{content:"}"}', "a brace in a string"],
  ["@layer base,utilities;", "the order of the layers"],
  [
    ".card{animation:fade 1s}@keyframes fade{from{opacity:0}to{opacity:1}}",
    "an animation a kept rule names",
  ],
])("keeps %s, %s", (css) => {
  expect(usedCss(css, MARKUP)).toBe(css);
});

test.each([
  [".missing{color:red}", "a class the markup lacks"],
  [".card.missing{color:red}", "a selector that needs a missing class too"],
  ["@media print{.missing{color:red}}", "a query that nothing is left in"],
  ["@keyframes spin{to{rotate:1turn}}", "an animation nothing names"],
  ['@font-face{font-family:"Inter";src:url(/inter.woff2)}', "a font, which would load early"],
  ["/* .card{color:red} */", "a comment"],
])("drops %s, %s", (css) => {
  expect(usedCss(css, MARKUP)).toBe("");
});
