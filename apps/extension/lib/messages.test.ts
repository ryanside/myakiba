import { describe, expect, test } from "bun:test";
import { MAX_PICK_TITLE } from "@myakiba/contracts/add/constants";
import { itemId } from "../test/fake-browser";
import { fromMfcPageSchema, pickCaptureSchema } from "./messages";

const MAX_PAGE_BYTES = 2 * 1024 * 1024;

const capture = {
  mfcItemId: 98_777,
  title: "Rem",
  html: "<html></html>",
  picture: { base64: "/9j/", contentType: "image/jpeg" },
};

describe("what a click on Pick captured", () => {
  test("is the Item's page, title and picture, or no title and no picture", () => {
    expect(pickCaptureSchema.parse(capture)).toEqual({ ...capture, mfcItemId: itemId(98_777) });
    expect(pickCaptureSchema.safeParse({ ...capture, title: null, picture: null }).success).toBe(
      true,
    );
  });

  test("takes a page up to the server's 2 MB, counted in UTF-8 bytes", () => {
    const withPage = (html: string) => pickCaptureSchema.safeParse({ ...capture, html }).success;

    expect(withPage("a".repeat(MAX_PAGE_BYTES))).toBe(true);
    expect(withPage("a".repeat(MAX_PAGE_BYTES + 1))).toBe(false);
    expect(withPage("レ".repeat(MAX_PAGE_BYTES / 2))).toBe(false);
  });

  test.each([
    ["an empty page", { html: "" }],
    ["a title over the cap", { title: "R".repeat(MAX_PICK_TITLE + 1) }],
    ["a string id", { mfcItemId: "98777" }],
    ["a picture that is not base64", { picture: { base64: "%", contentType: "image/jpeg" } }],
    ["a field more", { url: "https://myfigurecollection.net/item/98777" }],
  ])("with %s is refused", (_, overrides) => {
    expect(pickCaptureSchema.safeParse({ ...capture, ...overrides }).success).toBe(false);
  });
});

describe("a message from an MFC page", () => {
  test("mfc-pick carries the capture, and is refused when its capture is", () => {
    expect(fromMfcPageSchema.parse({ type: "mfc-pick", capture })).toEqual({
      type: "mfc-pick",
      capture: { ...capture, mfcItemId: itemId(98_777) },
    });
    expect(
      fromMfcPageSchema.safeParse({ type: "mfc-pick", capture: { ...capture, html: "" } }).success,
    ).toBe(false);
  });

  test("mfc-unpick names only the Item", () => {
    expect(fromMfcPageSchema.parse({ type: "mfc-unpick", mfcItemId: 98_777 })).toEqual({
      type: "mfc-unpick",
      mfcItemId: itemId(98_777),
    });
    expect(
      fromMfcPageSchema.safeParse({ type: "mfc-unpick", mfcItemId: 98_777, html: "" }).success,
    ).toBe(false);
  });
});
