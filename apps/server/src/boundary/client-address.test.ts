import { expect, mock, spyOn, test } from "bun:test";
import { initLogger } from "evlog";
import { countingEval } from "../../test/redis-counter";

process.env.DATABASE_URL = "postgres://unused@127.0.0.1:1/unused";
process.env.REDIS_HOST = "127.0.0.1";
process.env.REDIS_PORT = "1";
process.env.CLIENT_IP_HEADER = "X-Forwarded-For";

const storage = new Map<string, string>();
await mock.module("@myakiba/redis/client", () => ({
  redis: {
    get: async (key: string) => storage.get(key) ?? null,
    set: async (key: string, value: string) => storage.set(key, value),
    eval: countingEval(storage),
  },
}));
initLogger({ silent: true });
const { publicRoutes } = await import("./public-routes");

const WITHIN_LIMIT = 400;

const signIn = async (headers: Record<string, string>) => {
  const response = await publicRoutes.handle(
    new Request("https://server-host.test/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://second-site.test",
        ...headers,
      },
      body: JSON.stringify({ email: "collector@example.com", password: "wrong-password-1" }),
    }),
  );
  return response.status;
};

const signIns = async (requests: readonly Record<string, string>[]) => {
  storage.clear();
  const statuses: number[] = [];
  for (const headers of requests) statuses.push(await signIn(headers));
  return statuses;
};

test("each address the proxy names has its own sign-in limit", async () => {
  expect(
    await signIns([
      { "x-forwarded-for": "198.51.100.1" },
      { "x-forwarded-for": "198.51.100.1" },
      { "x-forwarded-for": "198.51.100.1" },
      { "x-forwarded-for": "198.51.100.1" },
      { "x-forwarded-for": "198.51.100.2" },
    ]),
  ).toEqual([WITHIN_LIMIT, WITHIN_LIMIT, WITHIN_LIMIT, 429, WITHIN_LIMIT]);
});

test("a client that sends the header itself through an appending proxy keeps its own limit", async () => {
  expect(
    await signIns([
      { "x-forwarded-for": "203.0.113.1, 198.51.100.1" },
      { "x-forwarded-for": "203.0.113.2, 198.51.100.1" },
      { "x-forwarded-for": "203.0.113.3, 203.0.113.4, 198.51.100.1" },
      { "x-forwarded-for": "198.51.100.1" },
      { "x-forwarded-for": "203.0.113.1, 198.51.100.2" },
    ]),
  ).toEqual([WITHIN_LIMIT, WITHIN_LIMIT, WITHIN_LIMIT, 429, WITHIN_LIMIT]);
});

test("a cf-connecting-ip the client sends does not move it to another limit", async () => {
  expect(
    await signIns(
      ["203.0.113.1", "203.0.113.2", "203.0.113.3", "203.0.113.4"].map((address) => ({
        "cf-connecting-ip": address,
        "x-forwarded-for": "198.51.100.1",
      })),
    ),
  ).toEqual([WITHIN_LIMIT, WITHIN_LIMIT, WITHIN_LIMIT, 429]);
});

test("Turnstile is told the address the limit counts", async () => {
  storage.clear();
  const siteverify = spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({ success: false }),
  );
  await signIn({
    "x-captcha-response": "token",
    "x-forwarded-for": "203.0.113.1, 198.51.100.1",
  });
  const [, request] = siteverify.mock.calls[0] ?? [];
  siteverify.mockRestore();
  expect(String(request?.body)).toContain('"remoteip":"198.51.100.1"');
});
