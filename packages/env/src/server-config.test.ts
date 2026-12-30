import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { Panic } from "better-result";

const validProductionEnv = {
  REDIS_HOST: "127.0.0.1",
  REDIS_PORT: "6379",
  AWS_BUCKET_REGION: "us-east-1",
  AWS_BUCKET_NAME: "pictures",
  CORS_ORIGIN: "https://myakiba.app",
  RESEND_API_KEY: "key",
  RESEND_FROM_EMAIL: "noreply@example.com",
  GOOGLE_CLIENT_ID: "id",
  GOOGLE_CLIENT_SECRET: "secret",
  TURNSTILE_SECRET_KEY: "key",
  BETTER_AUTH_SECRET: "s".repeat(32),
  BETTER_AUTH_URL: "https://myakiba.app",
  NODE_ENV: "production",
};

const savedEnv = { ...process.env };
let loads = 0;

beforeEach(() => {
  spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  for (const key of Object.keys(process.env)) Reflect.deleteProperty(process.env, key);
  Object.assign(process.env, savedEnv);
});

async function load(changes: Record<string, string>) {
  for (const key of Object.keys(process.env)) Reflect.deleteProperty(process.env, key);
  Object.assign(process.env, validProductionEnv, changes);
  loads += 1;
  return await import(`./server?load=${loads}`);
}

test.each([
  [
    "a 31-character BETTER_AUTH_SECRET",
    { BETTER_AUTH_SECRET: "s".repeat(31) },
    "BETTER_AUTH_SECRET",
  ],
  ["a CORS_ORIGIN entry with no scheme", { CORS_ORIGIN: "myakiba.app" }, "CORS_ORIGIN"],
  ["a CORS_ORIGIN entry with a path", { CORS_ORIGIN: "https://myakiba.app/" }, "CORS_ORIGIN"],
  ["an http CORS_ORIGIN entry", { CORS_ORIGIN: "http://myakiba.app" }, "CORS_ORIGIN"],
  [
    "an http://localhost CORS_ORIGIN entry on a public production server",
    { CORS_ORIGIN: "https://myakiba.app, http://localhost:3001" },
    "CORS_ORIGIN",
  ],
  [
    "an http .localhost CORS_ORIGIN entry on a public production server",
    { CORS_ORIGIN: "https://myakiba.app, http://v3000.localhost:3000" },
    "CORS_ORIGIN",
  ],
  [
    "an http origin that only ends in the letters localhost",
    { CORS_ORIGIN: "http://notlocalhost:3000", BETTER_AUTH_URL: "http://localhost:3000" },
    "CORS_ORIGIN",
  ],
  [
    "a CLIENT_IP_HEADER no request can carry",
    { CLIENT_IP_HEADER: "x real ip" },
    "CLIENT_IP_HEADER",
  ],
] as const)("the server refuses to start with %s", async (_case, changes, name) => {
  const loading = load(changes);
  await expect(loading).rejects.toBeInstanceOf(Panic);
  await expect(loading).rejects.toThrow(`Invalid environment variables: ${name}.`);
});

test.each([
  ["several https origins", { CORS_ORIGIN: "https://myakiba.app, https://www.myakiba.app" }],
  [
    "http://localhost in development",
    {
      NODE_ENV: "development",
      CORS_ORIGIN: "http://localhost:3001",
      BETTER_AUTH_URL: "http://localhost:3000",
    },
  ],
  [
    "http://localhost in a production build that itself runs on localhost",
    { CORS_ORIGIN: "http://localhost:3000", BETTER_AUTH_URL: "http://localhost:3000" },
  ],
  [
    "a .localhost name in a production build that itself runs on that name",
    { CORS_ORIGIN: "http://v3000.localhost:3000", BETTER_AUTH_URL: "http://v3000.localhost:3000" },
  ],
] as const)("the server starts with %s", async (_case, changes) => {
  const { env } = await load(changes);
  expect(env.CORS_ORIGIN.join(", ")).toBe(changes.CORS_ORIGIN);
});

test.each([
  ["cf-connecting-ip when CLIENT_IP_HEADER is not set", {}, "cf-connecting-ip"],
  ["cf-connecting-ip when compose passes it empty", { CLIENT_IP_HEADER: "" }, "cf-connecting-ip"],
  ["the header CLIENT_IP_HEADER names", { CLIENT_IP_HEADER: "X-Real-IP" }, "X-Real-IP"],
] as const)("the server reads the client's address from %s", async (_case, changes, header) => {
  const { env } = await load(changes);
  expect(env.CLIENT_IP_HEADER).toBe(header);
});
