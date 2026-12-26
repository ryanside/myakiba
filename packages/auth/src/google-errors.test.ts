import { afterAll, expect, spyOn, test } from "bun:test";
import { initLogger } from "evlog";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import * as z from "zod";
import { storage } from "../test/redis";

initLogger({ silent: true });
process.env.CORS_ORIGIN = "https://myakiba.app,https://www.myakiba.app";
const { auth } = await import("./server");

const googleAuth = betterAuth({
  ...auth.options,
  // Better Auth checks no callback address in tests unless told to.
  advanced: { ...auth.options.advanced, disableOriginCheck: false },
  database: memoryAdapter({ user: [], account: [], session: [], verification: [] }),
  plugins: [],
});
const logged = spyOn(console, "error").mockImplementation(() => {});
afterAll(() => logged.mockRestore());

const API = "http://localhost:3000/api/auth";

const start = (page: string) =>
  googleAuth.handler(
    new Request(`${API}/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: new URL(page).origin },
      body: JSON.stringify({ provider: "google", callbackURL: page, errorCallbackURL: page }),
    }),
  );

const comeBack = async (search: string, cookie = "") => {
  const response = await googleAuth.handler(
    new Request(`${API}/callback/google?${search}`, { headers: { cookie } }),
  );
  return response.headers.get("location");
};

test.each([
  "https://myakiba.app/login?redirect=%2Forders",
  "https://www.myakiba.app/signup",
  "https://www.myakiba.app/settings?section=account",
])("Cancel at Google goes back to %s", async (page) => {
  storage.clear();
  const started = await start(page);
  expect(started.status).toBe(200);
  const { url } = z.object({ url: z.url() }).parse(await started.json());
  const state = new URL(url).searchParams.get("state");
  const cookie = started.headers.getSetCookie().map((entry) => entry.split(";")[0]);

  const back = await comeBack(`error=access_denied&state=${state}`, cookie.join("; "));

  expect(back).toBe(`${page}${page.includes("?") ? "&" : "?"}error=access_denied`);
});

test("an error page on another site is refused", async () => {
  const started = await start("https://example.com/login");
  expect(started.status).toBe(403);
});

test("a sign-in Better Auth no longer knows goes to the login page with its error", async () => {
  expect(await comeBack("code=1&state=forgotten")).toBe(
    "https://myakiba.app/login?error=state_mismatch",
  );
  expect(await comeBack("code=1")).toBe("https://myakiba.app/login?error=state_not_found");
});
