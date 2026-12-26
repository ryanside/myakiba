import { mock } from "bun:test";

process.env.REDIS_HOST = "127.0.0.1";
process.env.REDIS_PORT = "1";
process.env.DATABASE_URL = "postgres://unused@127.0.0.1:1/unused";

/** What the Redis that auth talks to holds. Import this file before `../src/server`. */
export const storage = new Map<string, string>();

await mock.module("@myakiba/redis/client", () => ({
  redis: {
    get: async (key: string) => storage.get(key) ?? null,
    set: async (key: string, value: string) => storage.set(key, value),
    del: async (key: string) => storage.delete(key),
    getdel: async (key: string) => {
      const value = storage.get(key) ?? null;
      storage.delete(key);
      return value;
    },
    eval: async (_script: string, _keys: number, key: string) => {
      const count = Number(storage.get(key) ?? 0) + 1;
      storage.set(key, String(count));
      return count;
    },
  },
}));
