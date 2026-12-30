import { afterAll, mock, spyOn } from "bun:test";
import { initLogger } from "evlog";
import * as z from "zod";
import { parseJson } from "@myakiba/utils/parse-json";
import { createTestDatabase } from "./database";
import { countingEval } from "./redis-counter";

const mailSchema = z.object({ from: z.string(), to: z.string(), text: z.string() });

export type Sent = {
  readonly method?: string;
  readonly cookie?: string;
  readonly origin?: string;
  readonly body?: object;
};

/** The web addresses as test.env lists them, however the code reads that setting. */
export const WEB_ORIGINS = (process.env.CORS_ORIGIN ?? "").split(", ");

/**
 * The app as it is served, with real Postgres and real sign-in. Every optional service is on, since
 * one can change how the others behave: Better Auth's dashboard changes where sessions are kept.
 */
export async function wholeApp() {
  const redis = new Map<string, string>();
  await mock.module("@myakiba/redis/client", () => ({
    redis: {
      get: async (key: string) => redis.get(key) ?? null,
      set: async (key: string, value: string) => {
        redis.set(key, value);
        return "OK";
      },
      del: async (key: string) => Number(redis.delete(key)),
      getdel: async (key: string) => {
        const value = redis.get(key) ?? null;
        redis.delete(key);
        return value;
      },
      eval: countingEval(redis),
      ping: async () => "PONG",
    },
  }));
  initLogger({ enabled: false });

  const settings = {
    // Better Auth lets every origin in while NODE_ENV is test.
    NODE_ENV: "production",
    BETTER_AUTH_API_KEY: "dashboard-key-of-this-deployment",
  };
  const saved = Object.keys(settings).map((name) => [name, process.env[name]] as const);
  Object.assign(process.env, settings);
  afterAll(() => {
    for (const [name, value] of saved) {
      if (value === undefined) Reflect.deleteProperty(process.env, name);
      else process.env[name] = value;
    }
  });

  const mails: z.infer<typeof mailSchema>[] = [];
  spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(
      async (...[input, init]: Parameters<typeof fetch>) => {
        const { hostname } = new URL(input instanceof Request ? input.url : input);
        if (hostname === "api.resend.com")
          mails.push(parseJson(mailSchema, String(init?.body)).unwrap());
        return Response.json({ success: true, id: "mail" });
      },
      { preconnect: () => {} },
    ),
  );

  const db = await createTestDatabase();
  const { env } = await import("@myakiba/env/server");
  const { createApp } = await import("../src/app");
  const app = createApp({ drain: undefined, authDocs: undefined });

  /** A sign-in is counted for a minute, so each request comes from an address of its own. */
  let address = 0;
  const send = (path: string, { method, cookie, origin, body }: Sent = {}) =>
    app.handle(
      new Request(new URL(path, env.BETTER_AUTH_URL).href, {
        method: method ?? (body ? "POST" : "GET"),
        headers: {
          origin: origin ?? WEB_ORIGINS[0] ?? "",
          "x-captcha-response": "token",
          [env.CLIENT_IP_HEADER]: `10.0.${Math.floor(address / 256)}.${address++ % 256}`,
          ...(cookie !== undefined && { cookie }),
          ...(body && { "content-type": "application/json" }),
        },
        ...(body && { body: JSON.stringify(body) }),
      }),
    );

  return { app, db, env, mails, redis, send };
}

export const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");

export function linkIn(mail: { readonly text: string } | undefined): URL {
  const link = /https?:\S+/u.exec(mail?.text ?? "")?.[0];
  if (link === undefined) throw new Error("the last mail holds no link");
  return new URL(link);
}
