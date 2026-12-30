import { afterAll, expect, spyOn, test } from "bun:test";
import { initLogger } from "evlog";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import "../test/redis";

initLogger({ silent: true });
const { auth } = await import("./server");

const googleAuth = betterAuth({
  ...auth.options,
  database: memoryAdapter({ user: [], account: [], session: [], verification: [] }),
  plugins: [],
});
const logged = spyOn(console, "error").mockImplementation(() => {});
afterAll(() => logged.mockRestore());

test.each([
  ["code=1&state=forgotten", "state_mismatch"],
  ["code=1", "state_not_found"],
])(
  "a Google sign-in Better Auth no longer knows (%s) goes to the login page",
  async (search, code) => {
    const response = await googleAuth.handler(
      new Request(`https://server-host.test/api/auth/callback/google?${search}`),
    );
    expect(response.headers.get("location")).toBe(
      `https://first-site.test/login?forgotten=true&error=${code}`,
    );
  },
);
