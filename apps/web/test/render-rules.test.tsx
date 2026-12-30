import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { createContext, createElement as h, useContext } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { takeBrokenRules } from "./render-rules";

const Saving = createContext(false);

function brokenBy(...steps: readonly ReactNode[]): string {
  const [first, ...later] = steps;
  const { rerender } = render(first);
  for (const step of later) rerender(step);
  return takeBrokenRules().join("\n");
}

const noteCell = () =>
  function Note() {
    return <input aria-label="Note" />;
  };

// The lint refuses some of this markup where it is written in one place. The rules see it wherever
// it comes together, so these build it from parts.
const icon = h("svg");
const link = h("a", { href: "/" }, "Home");
const button = h("button", { type: "button" }, "Save");

test("a control inside another control is refused, by tag or by role", () => {
  expect(brokenBy(h("button", { type: "button" }, link))).toContain("<a> is inside <button>");
  expect(brokenBy(h("a", { href: "/" }, button))).toContain("<button> is inside <a>");
  const card = h("div", { role: "button" }, "Card", h("input", { type: "checkbox" }));
  expect(brokenBy(card)).toContain("<input> is inside <div>");
  const more = h("button", { type: "button" }, h("span", { tabIndex: 0 }, "More"));
  expect(brokenBy(more)).toContain("<span> is inside <button>");
});

test("controls side by side, in a group or in a popup a control opens are fine", () => {
  const popup = createPortal(button, document.body);
  const opener = h("button", { type: "button" }, "Open", popup);
  expect(brokenBy(h("div", { role: "group", tabIndex: 0 }, link, opener))).toBe("");
});

test("a control with nothing to read out is refused, also when it loses its text", () => {
  const unnamed = h("button", { type: "button" }, icon);
  expect(brokenBy(unnamed)).toContain("aria-label");
  expect(brokenBy(button, unnamed)).toContain("aria-label");
  expect(brokenBy(h("button", { type: "button", "aria-label": "Save" }, icon))).toBe("");
  expect(brokenBy(h("div", { "aria-hidden": true }, h("a", { href: "/" }, icon)))).toBe("");
});

test("what React itself warns about is refused", () => {
  expect(brokenBy(h("p", null, h("div")))).toContain("cannot be a descendant of");
  expect(brokenBy(h("ul", null, [h("li"), h("li")]))).toContain('unique "key" prop');
});

test("a length below zero, or one that is not a number, is refused", () => {
  expect(brokenBy(<p style={{ height: -0.0001 }} />)).toContain("height: -0.0001");
  expect(brokenBy(<p style={{ width: `${Number("x")}px` }} />)).toContain("width: NaNpx");
  expect(brokenBy(<p style={{ height: 0, minHeight: undefined, marginTop: -4 }} />)).toBe("");
});

test("a component built again while it is on screen is refused", () => {
  const [Before, After] = [noteCell(), noteCell()];
  expect(brokenBy(<Before />, <After />)).toContain("Note was on screen");
  expect(brokenBy(<Before key="a" />, <After key="b" />)).toBe("");
});

test("a component that reads what changes from a context keeps its elements", () => {
  function Note() {
    return <input aria-label="Note" disabled={useContext(Saving)} />;
  }
  const at = (saving: boolean) => (
    <Saving value={saving}>
      <Note />
    </Saving>
  );
  expect(brokenBy(at(false), at(true))).toBe("");
});
