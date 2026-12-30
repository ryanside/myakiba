import { afterAll, beforeAll, expect, test } from "bun:test";
import { chmod, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

type Step = {
  readonly id?: string;
  readonly run?: string;
  readonly shell?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly with?: { readonly tags?: string; readonly push?: boolean };
  readonly "continue-on-error"?: boolean;
};
type Job = {
  readonly needs?: string | readonly string[];
  readonly steps: readonly Step[];
  readonly strategy?: { readonly matrix: { readonly include: readonly Record<string, string>[] } };
  readonly "continue-on-error"?: boolean;
};

const root = path.resolve(import.meta.dir, "..");
const { jobs }: { jobs: Record<string, Job> } = Bun.YAML.parse(
  await Bun.file(path.join(root, ".github/workflows/deploy-production.yml")).text(),
) as { jobs: Record<string, Job> };
const compose = Bun.YAML.parse(
  await Bun.file(path.join(root, "docker-compose.production.yml")).text(),
) as { services: Record<string, { image: string }> };

const HOOK = "/api/v1/deploy?uuid=abc123&force=false";
const TOKEN = "1|deploy-token";
const OWNED = "ghcr.io/ryanside/";

let folder: string;
let platform: Bun.Server<undefined>;
let refusal: number | undefined;
const deployed: string[] = [];

/** Answers as Coolify's deploy webhook does: https://coolify.io/docs/core/automation/deploy-webhooks */
function coolify(request: Request): Response {
  const { pathname, search } = new URL(request.url);
  if (refusal !== undefined) return new Response("refused", { status: refusal });
  if (`${pathname}${search}` !== HOOK) return new Response("no such page", { status: 404 });
  if (request.method !== "POST") return new Response("use POST", { status: 405 });
  if (request.headers.get("authorization") !== `Bearer ${TOKEN}`) {
    return new Response("unauthenticated", { status: 401 });
  }
  deployed.push(search);
  return Response.json({ deployments: [] });
}

beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "deploy-workflow-"));
  // The checks the workflow runs first are CI's own, and CI runs them.
  for (const name of ["bun", "bunx"]) {
    await Bun.write(path.join(folder, name), "#!/bin/sh\n");
    await chmod(path.join(folder, name), 0o755);
  }
  platform = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: coolify });
});

afterAll(async () => {
  await platform.stop(true);
  await rm(folder, { recursive: true, force: true });
});

const filled = (text: string, context: ReadonlyMap<string, string>) =>
  text.replaceAll(/\$\{\{\s*(.+?)\s*\}\}/g, (_, name: string) => {
    const value = context.get(name);
    if (value === undefined) {
      throw new Error(`deploy-production.yml reads ${name}. Give it a value in this test.`);
    }
    return value;
  });

/** Runs a job's shell steps as GitHub does, once for each entry of its matrix. */
async function runJob(job: Job, secrets: Readonly<Record<string, string>> = {}) {
  let passed = true;
  let output = "";
  const pushed: string[] = [];
  for (const matrix of job.strategy?.matrix.include ?? [{}]) {
    const context = new Map([
      ["github.sha", "0123456789abcdef"],
      ["secrets.COOLIFY_WEBHOOK", new URL(HOOK, platform.url).href],
      ["secrets.COOLIFY_TOKEN", TOKEN],
      ...Object.entries(secrets).map(([name, value]) => [`secrets.${name}`, value] as const),
      ...Object.entries(matrix).map(([name, value]) => [`matrix.${name}`, value] as const),
    ]);
    for (const step of job.steps) {
      const { tags, push } = step.with ?? {};
      if (tags !== undefined && push === true)
        pushed.push(...filled(tags, context).trim().split(/\s+/));
      if (step.run === undefined) continue;
      const outputs = path.join(folder, crypto.randomUUID());
      await Bun.write(outputs, "");
      const env = Object.entries(step.env ?? {}).map(([name, value]) => [
        name,
        filled(value, context),
      ]);
      const flags = step.shell === "bash" ? ["-eo", "pipefail"] : ["-e"];
      const child = Bun.spawn(["bash", ...flags, "-c", filled(step.run, context)], {
        cwd: folder,
        env: {
          PATH: `${folder}:${process.env.PATH}`,
          GITHUB_REPOSITORY: "Ryanside/Myakiba",
          GITHUB_OUTPUT: outputs,
          ...Object.fromEntries(env),
        },
        stdout: "pipe",
        stderr: "pipe",
      });
      const [stdout, stderr, code] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      output += stdout + stderr;
      const written = await Bun.file(outputs).text();
      for (const [, name = "", value = ""] of written.matchAll(/^(\w+)=(.*)$/gm)) {
        context.set(`steps.${step.id}.outputs.${name}`, value);
      }
      if (code !== 0 && !step["continue-on-error"]) {
        passed = false;
        break;
      }
    }
  }
  return { passed: passed || job["continue-on-error"] === true, output, pushed };
}

function jobsBefore(id: string): Set<string> {
  const needs = [jobs[id]?.needs ?? []].flat();
  return new Set(needs.flatMap((needed) => [needed, ...jobsBefore(needed)]));
}

test("the deploy workflow publishes the images production pulls, then has Coolify deploy them once", async () => {
  const published = new Map<string, readonly string[]>();
  for (const [id, job] of Object.entries(jobs)) {
    const already = deployed.length;
    const { passed, output, pushed } = await runJob(job);
    expect({ id, passed }, output).toEqual({ id, passed: true });
    published.set(id, pushed);
    if (deployed.length === already) continue;
    const ready = [...jobsBefore(id)].flatMap((earlier) => published.get(earlier) ?? []);
    const pulled = Object.values(compose.services)
      .map(({ image }) => image.replace(/\$\{MYAKIBA_IMAGE_TAG:-(\w+)\}/, "$1"))
      .filter((image) => image.startsWith(OWNED));
    expect(pulled.length).toBeGreaterThan(0);
    expect(ready).toEqual(expect.arrayContaining(pulled));
  }
  expect(deployed).toHaveLength(1);
});

test("a deploy that Coolify refuses, or never hears of, fails its job", async () => {
  const deploys = Object.values(jobs).filter((job) =>
    JSON.stringify(job).includes("secrets.COOLIFY_WEBHOOK"),
  );
  expect(deploys.length).toBeGreaterThan(0);
  for (const job of deploys) {
    for (const status of [400, 401, 404, 429, 500, 503]) {
      refusal = status;
      const { passed } = await runJob(job);
      expect({ status, passed }).toEqual({ status, passed: false });
    }
    refusal = undefined;
    const { passed } = await runJob(job, { COOLIFY_WEBHOOK: "http://127.0.0.1:1/deploy" });
    expect(passed).toBe(false);
  }
});
