import { beforeAll, expect, mock, test } from "bun:test";

process.env.REDIS_HOST = "127.0.0.1";
process.env.REDIS_PORT = "1";
process.env.DATABASE_URL = "postgres://unused@127.0.0.1:1/unused";
await mock.module("@myakiba/redis/client", () => ({ redis: {} }));
let generations = 0;
const original = { ...(await import("better-auth")) };
await mock.module("better-auth", () => ({
  ...original,
  betterAuth: () => ({
    api: {
      generateOpenAPISchema: async () => {
        generations++;
        return { paths: { "/ok": { get: { tags: [] } } }, components: { schemas: {} } };
      },
    },
  }),
}));
const { OpenAPI } = await import("./server");
// A hook runs later than this file's own code, so it also counts a generation the import started and did not wait for.
let generatedByImport = -1;
beforeAll(() => {
  generatedByImport = generations;
});

test("importing auth does not generate OpenAPI", () => {
  expect(generatedByImport).toBe(0);
});

test("OpenAPI requests share one generated schema", async () => {
  const [components, paths] = await Promise.all([
    OpenAPI.components(),
    OpenAPI.getPaths("/api/auth"),
  ]);
  expect(components).toMatchObject({ schemas: {} });
  expect(paths).toEqual({ "/api/auth/ok": { get: { tags: ["Better Auth"] } } });
  expect(generations).toBe(1);
});
