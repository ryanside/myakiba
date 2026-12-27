import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

async function latePicture(index: number): Promise<Response> {
  await Bun.sleep(120);
  const height = 40 + (((index * 1597 + 511) % 3989) % 120);
  return new Response(
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="${height}"><rect width="80" height="${height}" fill="hsl(${(index * 47) % 360} 50% 50%)"/></svg>`,
    { headers: { "content-type": "image/svg+xml", "cache-control": "max-age=600" } },
  );
}

/**
 * Builds and serves the page in `e2e/<name>/`. A route answers the page, and a missing file 404. The
 * mode "test" keeps React's development warnings, for a check that reads the console.
 */
export async function serveHarness(name: string, mode: "production" | "test" = "production") {
  const out = mkdtempSync(path.join(tmpdir(), `${name}-`));
  const build = Bun.spawnSync(
    [
      "env",
      `NODE_ENV=${mode}`,
      "VITE_SERVER_URL=http://127.0.0.1:9",
      "VITE_TURNSTILE_SITE_KEY=e2e",
      "bun",
      "run",
      `e2e:build:${name}`,
      "--outDir",
      out,
      "--emptyOutDir",
      "--logLevel",
      "error",
    ],
    {
      cwd: path.join(import.meta.dir, ".."),
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  if (build.exitCode !== 0) throw new Error(`The ${name} harness did not build`);
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      const picture = /^\/pictures\/(\d+)/u.exec(pathname);
      if (picture) return await latePicture(Number(picture[1]));
      const file = Bun.file(path.join(out, pathname));
      if (await file.exists()) {
        const kept = pathname.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "no-cache";
        return new Response(file, { headers: { "cache-control": kept } });
      }
      if (path.extname(pathname)) return new Response("", { status: 404 });
      return new Response(Bun.file(path.join(out, "index.html")));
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
