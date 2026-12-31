import { expect, test } from "bun:test";
import { initLogger } from "evlog";
import { clearRedis } from "../test/redis";

initLogger({ silent: true });
const { auth } = await import("./server");

const BODIES = {
  "/sign-up/email": { name: "Collector", email: "new@example.com", password: "password-123456" },
  "/sign-in/email": { email: "collector@example.com", password: "password-123456" },
  "/sign-in/username": { username: "collector", password: "password-123456" },
  "/request-password-reset": { email: "collector@example.com" },
  "/send-verification-email": { email: "collector@example.com" },
} as const;

test.each(Object.keys(BODIES) as (keyof typeof BODIES)[])(
  "%s without a Turnstile token answers 400",
  async (path) => {
    await clearRedis();
    const response = await auth.handler(
      new Request(`http://localhost:3000/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3001" },
        body: JSON.stringify(BODIES[path]),
      }),
    );
    expect({ status: response.status, body: await response.json() }).toEqual({
      status: 400,
      body: { code: "MISSING_RESPONSE", message: "Missing CAPTCHA response" },
    });
  },
);
