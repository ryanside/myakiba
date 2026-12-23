import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Builds the pages of long lists and serves them, each at the path the app gives it. */
export async function serveHarness() {
  const out = mkdtempSync(path.join(tmpdir(), "ordered-list-"));
  const build = Bun.spawnSync(
    [
      "env",
      "VITE_SERVER_URL=http://127.0.0.1:9",
      "VITE_TURNSTILE_SITE_KEY=e2e",
      "bun",
      "run",
      "e2e:build:ordered-list",
      "--outDir",
      out,
      "--emptyOutDir",
      "--logLevel",
      "error",
    ],
    {
      cwd: path.join(import.meta.dir, "../.."),
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  if (build.exitCode !== 0) throw new Error("The ordered list harness did not build");
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const file = Bun.file(path.join(out, new URL(request.url).pathname));
      return new Response((await file.exists()) ? file : Bun.file(path.join(out, "index.html")));
    },
  });
  return {
    href: server.url.href,
    stop: async () => {
      await server.stop(true);
      rmSync(out, { recursive: true, force: true });
    },
  } as const;
}
