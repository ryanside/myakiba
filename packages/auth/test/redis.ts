import { afterAll, mock } from "bun:test";

const url = process.env.TEST_REDIS_URL;
if (!url) throw new Error("Set TEST_REDIS_URL to a Redis server this test can write to");
const { hostname, port, password } = new URL(url);
process.env.REDIS_HOST = hostname;
process.env.REDIS_PORT = port || "6379";
if (password) process.env.REDIS_PASSWORD = decodeURIComponent(password);
process.env.DATABASE_URL = "postgres://unused@127.0.0.1:1/unused";

const { redis: unprefixed } = await import("@myakiba/redis/client");
const keyPrefix = `test:auth:${crypto.randomUUID()}:`;
export const redis = unprefixed.duplicate({ keyPrefix });
await mock.module("@myakiba/redis/client", () => ({ redis }));

export async function clearRedis(): Promise<void> {
  const keys = await unprefixed.keys(`${keyPrefix}*`);
  if (keys.length > 0) await unprefixed.del(...keys);
}

afterAll(async () => {
  await clearRedis();
  redis.disconnect();
  unprefixed.disconnect();
});
