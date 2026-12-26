import { describe, expect, test } from "bun:test";
import { PRODUCTION_EXTENSION_ORIGINS, webOriginsOf } from "@myakiba/env/extension";
import { assertReleaseOrigins } from "./release-profile";

const LOOPBACK = { ...PRODUCTION_EXTENSION_ORIGINS, WXT_WEB_ORIGIN: "http://localhost:1" };

test("a release works at both addresses of the live site, and any other build at its own alone", () => {
  expect(webOriginsOf("https://myakiba.app")).toEqual([
    "https://myakiba.app",
    "https://www.myakiba.app",
  ]);
  for (const own of [
    "https://myakiba.example.com",
    "https://www.myakiba.app",
    "http://myakiba.app",
  ])
    expect(webOriginsOf(own)).toEqual([own]);
});

describe("assertReleaseOrigins", () => {
  test("a production build with the production origins passes", () => {
    expect(() =>
      assertReleaseOrigins({ mode: "production", command: "build" }, PRODUCTION_EXTENSION_ORIGINS),
    ).not.toThrow();
  });

  test.each(["production", "staging"])("a %s build with another origin fails", (mode) => {
    expect(() => assertReleaseOrigins({ mode, command: "build" }, LOOPBACK)).toThrow(
      "WXT_WEB_ORIGIN",
    );
  });

  test.each([
    ["the e2e build", { mode: "e2e", command: "build" }],
    ["dev", { mode: "development", command: "serve" }],
  ] as const)("%s may use other origins", (_, build) => {
    expect(() => assertReleaseOrigins(build, LOOPBACK)).not.toThrow();
  });
});
