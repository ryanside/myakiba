import { afterAll } from "bun:test";
import Redis from "ioredis";

/** A client whose keys no other test file sees. `clear` deletes them. */
export function testRedis() {
  const url = process.env.TEST_REDIS_URL;
  if (!url) throw new Error("Set TEST_REDIS_URL to a Redis server this test can write to");
  const keyPrefix = `test:server:${crypto.randomUUID()}:`;
  const redis = new Redis(url, { keyPrefix });
  const unprefixed = new Redis(url);
  const clear = async () => {
    const keys = await unprefixed.keys(`${keyPrefix}*`);
    if (keys.length > 0) await unprefixed.del(...keys);
  };
  afterAll(async () => {
    await clear();
    redis.disconnect();
    unprefixed.disconnect();
  });
  return { redis, clear };
}
