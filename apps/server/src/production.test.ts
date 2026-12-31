import { afterAll, expect, mock, test } from "bun:test";
import { initLogger } from "evlog";
import { countingEval } from "../test/redis-counter";

const store = new Map<string, string>();
await mock.module("@myakiba/redis/client", () => ({
  redis: {
    get: async (key: string) => store.get(key) ?? null,
    set: async (key: string, value: string) => store.set(key, value),
    del: async (key: string) => store.delete(key),
    eval: countingEval(store),
  },
}));

const saved = { NODE_ENV: process.env.NODE_ENV, CORS_ORIGIN: process.env.CORS_ORIGIN };
process.env.NODE_ENV = "production";
process.env.CORS_ORIGIN = "https://myakiba.test";
afterAll(() => Object.assign(process.env, saved));

initLogger({ enabled: false });
const { createApp } = await import("./app");
const app = await createApp({ drain: undefined, authDocs: undefined });

test.each([
  "/openapi",
  "/openapi/json",
  "/api/auth/reference",
  "/api/auth/open-api/generate-schema",
])("production answers 404 for the API docs at %s", async (path) => {
  const response = await app.handle(
    new Request(`http://localhost${path}`, { headers: { accept: "application/json" } }),
  );
  expect(response.status).toBe(404);
});
