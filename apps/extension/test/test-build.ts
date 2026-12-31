import { rm } from "node:fs/promises";
import path from "node:path";
import { build } from "wxt";

type Browser = "chrome" | "firefox";

const ROOT = path.join(import.meta.dir, "..");
/** Its own for each process, because a build empties the folder first and CI runs copies of a test at once. */
const OUT_DIR = path.join(ROOT, `.output/lib-test-${process.pid}`);
export const E2E_OUT_DIR = path.join(ROOT, ".output");

export const BUILD_TIMEOUT_MS = 120_000;

export const testOutput = (browser: Browser) => path.join(OUT_DIR, `${browser}-mv3-e2e`);

export const removeTestOutput = () => rm(OUT_DIR, { recursive: true, force: true });

export async function buildForTest(
  browser: Browser,
  origins: Readonly<Record<string, string>>,
  outDir = OUT_DIR,
): Promise<void> {
  const child = Bun.spawn(["bun", import.meta.path, browser, outDir], {
    cwd: ROOT,
    env: { ...process.env, ...origins },
    stdout: "ignore",
    stderr: "pipe",
  });
  const stderr = await new Response(child.stderr).text();
  if ((await child.exited) !== 0) throw new Error(`the ${browser} build failed\n${stderr}`);
}

if (import.meta.main) {
  const [browser, outDir] = process.argv.slice(2);
  if (browser !== "chrome" && browser !== "firefox") throw new Error(`no browser ${browser}`);
  await build({ root: ROOT, browser, mode: "e2e", outDir });
}
