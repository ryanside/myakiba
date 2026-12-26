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

/** Builds and serves the page in `e2e/<name>/`. A path with no file answers the page. */
export async function serveHarness(name: string) {
  const out = mkdtempSync(path.join(tmpdir(), `${name}-`));
  const build = Bun.spawnSync(
    [
      "env",
      "NODE_ENV=production",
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
