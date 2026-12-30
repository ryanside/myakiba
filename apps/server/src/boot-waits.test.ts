import { afterAll, expect, test } from "bun:test";

/** Takes every connection and never answers, as a Postgres or Redis that hangs does. */
const silent = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } });
afterAll(() => silent.stop(true));

/**
 * Starts the real index.ts beside services that never answer. It ends when the server listens, or
 * when it first asks sign-in or another service for something, which can take any time.
 */
async function bootWith(settings: Record<string, string | undefined>) {
  const child = Bun.spawn(
    [
      process.execPath,
      "--env-file=test.env",
      "--eval",
      `
    import { mock } from "bun:test";
    const end = (outcome) => { console.log("BOOT " + outcome); process.exit(0); };
    const asked = (name) => new Proxy(() => {}, {
      get: (_target, key) => asked(name + "." + String(key)),
      apply: () => end("asks " + name),
    });
    await mock.module("@myakiba/auth/server", () => ({
      auth: asked("auth"), OpenAPI: asked("OpenAPI"), hasSessionCookie: () => false,
    }));
    globalThis.fetch = asked("fetch");
    Bun.serve = () => end("listens");
    await import(${JSON.stringify(new URL("index.ts", import.meta.url).pathname)});
  `,
    ],
    {
      env: {
        ...process.env,
        OPENAPI_AUTH_DOCS: undefined,
        POSTHOG_API_KEY: undefined,
        REDIS_PORT: String(silent.port),
        DATABASE_URL: `postgres://unused@127.0.0.1:${silent.port}/unused`,
        ...settings,
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return /^BOOT (.+)$/mu.exec(stdout)?.[1] ?? `${stdout}${stderr}`;
}

// The slow steps are off until their own setting asks for them, never on by a guess from NODE_ENV.
test.concurrent.each([
  ["development", {}, "listens"],
  ["test", {}, "listens"],
  ["production", {}, "listens"],
  ["left out", { NODE_ENV: undefined }, "listens"],
  ["development", { OPENAPI_AUTH_DOCS: "true" }, "asks OpenAPI.components"],
  ["production", { OPENAPI_AUTH_DOCS: "true" }, "listens"],
])("with NODE_ENV %s and %p the server first %s", async (NODE_ENV, settings, outcome) => {
  expect(await bootWith({ NODE_ENV, ...settings })).toBe(outcome);
});
