import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { cp, symlink } from "node:fs/promises";
import path from "node:path";
import { dockerStandIn } from "./docker-stand-in";
import type { Trouble } from "./docker-stand-in";

const root = path.resolve(import.meta.dir, "..");
const SMOKE = path.join(root, "scripts/image-smoke.sh");
const VERIFY = ["bash", path.join(root, ".agents/skills/verify-myakiba/scripts/verify.sh")];
const LIMIT_S = 0.5;
const TAKEN_PREFIXES = ["myakiba", "image-smoke", "mine"];
const CI_IMAGE = "myakiba-server:ci";

// Each test starts hundreds of processes.
setDefaultTimeout(30_000);

/** The smoke with its time limit cut to LIMIT_S, so the script needs no setting that only this test uses. */
let quickSmoke: string;
let docker: Awaited<ReturnType<typeof dockerStandIn>>;
let before: string[];
/** How often a smoke that passes asks Docker, and its server. */
let passing: { readonly commands: number; readonly answers: number };

beforeAll(async () => {
  docker = await dockerStandIn();
  const script = await Bun.file(SMOKE).text();
  const quick = script
    .replace(/^timeout=.*$/mu, `timeout=${LIMIT_S}`)
    .replaceAll('$(dirname "$0")/..', root);
  if (!quick.includes(`\ntimeout=${LIMIT_S}\n`))
    throw new Error(
      "image-smoke.sh has no line that starts with timeout=. Cut its new limit here.",
    );
  quickSmoke = path.join(docker.folder, "quick-smoke.sh");
  await Bun.write(quickSmoke, quick);
  for (const prefix of TAKEN_PREFIXES) {
    for (const name of ["postgres", "redis", "server", "db-push"]) {
      docker.put("container", `${prefix}-${name}`);
      docker.put("image", `${prefix}-${name}`);
    }
    docker.put("network", `${prefix}-net`);
  }
  docker.put("image", CI_IMAGE, [
    "BUILD_ID=ci",
    "VITE_SERVER_URL=http://vite-server-url.image-smoke.invalid",
    "VITE_TURNSTILE_SITE_KEY=vite-turnstile-site-key-image-smoke",
  ]);
  before = docker.madeBy();
  passing = await smoke("a smoke to count");
});

afterAll(() => docker.close());

/** What holds after any run of any script: it used and removed only what it had made. */
function expectOthersUntouched() {
  expect(docker.trespasses.splice(0)).toEqual([]);
  expect(docker.madeBy()).toEqual(before);
}

async function smoke(
  name: string,
  args: readonly string[] = [],
  trouble: Trouble = {},
  env = {},
  script = SMOKE,
) {
  const run = await docker.run(name, ["bash", script, ...args], { trouble, env });
  return { ...run, name, left: [...docker.madeBy(name), ...run.files] };
}

test("image smokes started at once all pass, and each leaves only what was there before it", async () => {
  const runs = await Promise.all([
    smoke("one smoke"),
    smoke("another smoke"),
    smoke("a smoke without Redis", ["--redis", "unreachable", `server=${CI_IMAGE}`]),
  ]);
  for (const { name, passed, output, left } of runs) {
    expect({ name, passed, left }, output).toEqual({ name, passed: true, left: [] });
  }
  expectOthersUntouched();
});

test("an image smoke given the name of containers that exist leaves them alone", async () => {
  const runs = await Promise.all(
    TAKEN_PREFIXES.map((prefix) => smoke(`smoke ${prefix}`, [], {}, { SMOKE_PREFIX: prefix })),
  );
  expect(runs.flatMap(({ left }) => left)).toEqual([]);
  expectOthersUntouched();
});

test("an image smoke fails and cleans up when its server dies or is late", async () => {
  const { answers } = passing;
  const deaths = [0, Math.ceil(answers / 2), answers].map((serverDiesAfter) => ({
    serverDiesAfter,
  }));
  const late = ["/health", "/api/auth/ok"].map((slow) => ({
    late: { path: slow, ms: LIMIT_S * 1500 },
  }));
  const runs = await Promise.all(
    [...deaths, ...late, { dbPushFails: true } as const].map((trouble) =>
      smoke(JSON.stringify(trouble), [], trouble, {}, quickSmoke),
    ),
  );
  for (const { name, passed, output, left } of runs) {
    expect({ name, passed, left }, output).toEqual({ name, passed: false, left: [] });
  }
  expectOthersUntouched();
});

test("a script that asks its server something new fails with where to teach the answer", async () => {
  const asks = `docker run -d --name new-question -p 127.0.0.1::3000 ${CI_IMAGE} >/dev/null
    code=$(curl -s -o /dev/null -w '%{http_code}' "http://$(docker port new-question 3000)/assets/new")
    docker rm -fv new-question >/dev/null
    [ "$code" = 200 ]`;
  const { passed, output } = await docker.run("a new question", ["bash", "-c", asks]);
  expect(passed).toBe(false);
  expect(output).toContain("scripts/docker-stand-in.ts");
  expectOthersUntouched();
});

test("an image smoke cleans up wherever a signal stops it, in its cleanup too", async () => {
  const { commands } = passing;
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  const points = Array.from(
    { length: Math.ceil(commands / 4) },
    (_, index) => commands - 4 * index,
  );
  const runs = await Promise.all(
    points.map((at, index) => {
      const by = signals[index % signals.length] ?? "SIGINT";
      return smoke(`${by} at Docker command ${at}`, [], { interrupted: { at, by } });
    }),
  );
  for (const { name, output, left } of runs) {
    expect({ name, left }, output).toEqual({ name, left: [] });
  }
  expectOthersUntouched();
});

test("verification boots started at once take addresses of their own, and down removes all of a boot", async () => {
  const env = { VERIFY_HOME: path.join(docker.folder, "verify") };
  const names = ["one boot", "another boot"];
  const boots = await Promise.all(
    names.map((name) =>
      docker.run(name, [...VERIFY, "up"], { env, trouble: { takesTurns: true } }),
    ),
  );
  for (const { passed, output } of boots) expect(passed, output).toBe(true);
  const urls = boots.map(({ output }) => /^ready: .* url=(\S+)/m.exec(output)?.[1]);
  expect(new Set(urls).size).toBe(names.length);

  const troubled = {
    "a boot whose db-push fails": { dbPushFails: true },
    "an interrupted boot": { interrupted: { at: 12, by: "SIGINT" } },
  } satisfies Record<string, Trouble>;
  const started = new Map(
    boots.map(({ output }, index) => [names[index] ?? "", /run=(\S+)/.exec(output)?.[1] ?? ""]),
  );
  await Promise.all(
    Object.entries(troubled).map(async ([name, trouble]) => {
      const { passed, output } = await docker.run(name, [...VERIFY, "up"], { env, trouble });
      expect(passed, output).toBe(false);
      started.set(name, /^run (\S+):/m.exec(output)?.[1] ?? "");
    }),
  );
  for (const [name, run] of started) {
    const { passed, output, files } = await docker.run(name, [...VERIFY, "down", run], { env });
    expect({ passed, left: [...docker.madeBy(name), ...files] }, output).toEqual({
      passed: true,
      left: [],
    });
  }
  const states = [...new Bun.Glob("*/state.env").scanSync({ cwd: env.VERIFY_HOME })];
  expect(states).toEqual([]);
  expectOthersUntouched();
});

test("the load tests of two checkouts run side by side", async () => {
  const checkouts = await Promise.all(
    ["one checkout", "another checkout"].map(async (name) => {
      const checkout = path.join(docker.folder, name);
      const scripts = path.join(checkout, "scripts/perf");
      await cp(path.join(root, "scripts/perf"), scripts, { recursive: true });
      await symlink(path.join(root, "packages"), path.join(checkout, "packages"));
      const stack = JSON.stringify(path.join(scripts, "stack.ts"));
      const run = (command: "up" | "down") =>
        docker.run(name, [
          process.execPath,
          "-e",
          `const stack = await import(${stack}); await stack.${command}();`,
        ]);
      return { name, run };
    }),
  );
  for (const command of ["up", "down"] as const) {
    for (const { run } of checkouts) {
      const { passed, output } = await run(command);
      expect(passed, output).toBe(true);
    }
  }
  for (const { name } of checkouts) expect(docker.madeBy(name)).toEqual([]);
  expectOthersUntouched();
});
