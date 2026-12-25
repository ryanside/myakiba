import { expect, test } from "bun:test";
import { createId } from "./create-id";

const ids = Array.from({ length: 50_000 }, createId);

test("an id is 24 lowercase letters and digits and starts with a letter", () => {
  expect(ids.filter((id) => !/^[a-z][a-z0-9]{23}$/u.test(id))).toEqual([]);
});

test("no id repeats", () => {
  expect(new Set(ids).size).toBe(ids.length);
});

test("every place in an id takes many characters", () => {
  const seen = Array.from({ length: 24 }, (_, place) => new Set(ids.map((id) => id.charAt(place))));
  expect(seen.filter((characters) => characters.size < 16)).toEqual([]);
});
