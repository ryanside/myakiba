import { createLogger } from "evlog";
import Redis from "ioredis";
import { env } from "@myakiba/env/redis";

export const redis = new Redis({
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  password: env.REDIS_PASSWORD,
  retryStrategy(times: number): number {
    return Math.max(Math.min(Math.exp(times), 20_000), 1000);
  },
});

redis.on("error", (error) => {
  const connectionLog = createLogger({ action: "redis.connection", outcome: "error" });
  connectionLog.error(error);
  connectionLog.emit();
});
