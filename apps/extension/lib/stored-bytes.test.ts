import { describe, expect, test } from "bun:test";
import { storedBytes } from "./stored-bytes";

const utf8 = (text: string) => new TextEncoder().encode(text).byteLength;

describe("an item's stored size", () => {
  test("is its key's UTF-8 plus its value's JSON", () => {
    expect(storedBytes("ké", "é€😀")).toBe(utf8('ké"é€😀"'));
  });

  test("counts `<` as its six-byte escape", () => {
    expect(storedBytes("k", "<p>")).toBe('k"\\u003Cp>"'.length);
  });

  test("counts line and paragraph separators as their six-byte escapes", () => {
    expect(storedBytes("k", "\u2028\u2029")).toBe('k"\\u2028\\u2029"'.length);
  });

  test("counts control characters as their escapes", () => {
    expect(storedBytes("k", "\u0000\u001F\b\f\n\r\t")).toBe(
      'k"\\u0000\\u001F\\b\\f\\n\\r\\t"'.length,
    );
    expect(storedBytes("k", '"\\/\u007F')).toBe('k"\\"\\\\/\u007F"'.length);
  });

  test("leaves out object fields that are undefined, as the browser does", () => {
    expect(storedBytes("k", { a: undefined, b: [1, null, true, {}, []] })).toBe(
      'k{"b":[1,null,true,{},[]]}'.length,
    );
  });
});
