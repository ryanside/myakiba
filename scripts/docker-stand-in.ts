import { chmod, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

/** Who made a thing. The operator made what was there before any run. */
const OPERATOR = "the operator";

type Kind = "container" | "image" | "network" | "volume";

type Thing = {
  readonly kind: Kind;
  readonly id: string;
  readonly name: string;
  readonly by: string;
  readonly labels: readonly string[];
};

type Container = Thing & {
  readonly kind: "container";
  readonly network: string | undefined;
  readonly env: readonly string[];
  readonly image: string;
  readonly volume: Thing | undefined;
  status: "created" | "running" | "exited";
  exitCode: number;
  server?: Bun.Server<undefined>;
};

/** What goes wrong in a run. */
export type Trouble = {
  /** The server container dies once it has given this many answers. */
  readonly serverDiesAfter?: number;
  /** The server answers this path only this long after it is first asked, however late that is. */
  readonly late?: { readonly path: string; readonly ms: number };
  readonly dbPushFails?: true;
  /** The run gets this signal while Docker carries out its command of this number. */
  readonly interrupted?: { readonly at: number; readonly by: NodeJS.Signals };
  /** Such runs take turns, one command each, so what one of them finds free the next one finds free too. */
  readonly takesTurns?: true;
};

type Run = {
  readonly trouble: Trouble;
  readonly interrupt: () => void;
  commands: number;
  answers: number;
};

const DOCKER = `#!/bin/sh
reply=$(printf '%s\\0' "$@" | curl -sS --data-binary @- --unix-socket "$STAND_IN/socket" "http://docker/$STAND_IN_RUN") || exit 125
code=\${reply%%:*}
[ "$code" = 0 ] || exec >&2
[ -z "\${reply#*:}" ] || printf '%s\\n' "\${reply#*:}"
exit "$code"
`;
const BUN = `#!/bin/sh
"${process.execPath}" "$@"
code=$?
docker info >/dev/null
exit "$code"
`;

const FLAGS_WITH_VALUES = new Map<string, readonly string[]>(
  Object.entries({
    build: ["--label", "-f", "-t", "--build-arg"],
    run: ["--label", "--name", "--network", "-e", "-p", "-v", "-w", "--cpus", "--user"],
    exec: ["-e"],
    ps: ["--filter"],
    images: ["--filter"],
    inspect: ["-f"],
    logs: ["--tail"],
    "network create": ["--label"],
    "network ls": ["--filter"],
  }),
);

class RefusedError extends Error {
  override name = "RefusedError";
}

function parse(command: string, args: readonly string[]) {
  const flags = new Map<string, string[]>();
  const rest: string[] = [];
  const valued = FLAGS_WITH_VALUES.get(command) ?? [];
  const endsAtFirstName = command === "run" || command === "exec";
  for (let index = 0; index < args.length; index++) {
    const [flag = "", inline] = (args[index] ?? "").split(/[=](.*)/s);
    if (!flag.startsWith("-") || (endsAtFirstName && rest.length > 0)) {
      rest.push(args[index] ?? "");
      continue;
    }
    const value = valued.includes(flag) ? (inline ?? args[++index] ?? "") : "";
    flags.set(flag, [...(flags.get(flag) ?? []), value]);
  }
  const all = (flag: string) => flags.get(flag) ?? [];
  return { all, one: (flag: string) => all(flag)[0], has: (flag: string) => flags.has(flag), rest };
}

const HTML = {
  "content-type": "text/html",
  "x-frame-options": "DENY",
  "content-security-policy": "default-src 'self'; frame-ancestors 'none'",
};

function answer(pathname: string, healthy: string): Response {
  if (pathname === "/health") {
    return Response.json({ status: healthy }, { status: healthy === "ok" ? 200 : 503 });
  }
  if (pathname.startsWith("/api/") || pathname.startsWith("/minio/")) return Response.json({});
  if (pathname === "/assets/app-1a2b3c.js") {
    return new Response("", {
      headers: { "cache-control": "public, max-age=31536000, immutable" },
    });
  }
  if (pathname.startsWith("/assets/")) {
    return new Response("", { status: 404, headers: { "cache-control": "no-store" } });
  }
  return new Response('<div id="app"></div>', { headers: HTML });
}

/** The Docker commands our scripts use, with every container, image, network and volume in memory. */
export async function dockerStandIn() {
  const folder = await mkdtemp(path.join(tmpdir(), "docker-stand-in-"));
  await mkdir(path.join(folder, "bin"));
  for (const [name, script] of [
    ["docker", DOCKER],
    ["bun", BUN],
  ] as const) {
    await Bun.write(path.join(folder, "bin", name), script);
    await chmod(path.join(folder, "bin", name), 0o755);
  }

  const things = new Map<string, Thing | Container>();
  const runs = new Map<string, Run>();
  /** Each time a run changed or used what another one made. */
  const trespasses: string[] = [];
  const waiting = new Map<string, () => void>();
  const takingTurns = new Set<string>();

  const add = <T extends Thing>(thing: Omit<T, "id">): T => {
    const added = { ...thing, id: Bun.randomUUIDv7().replaceAll("-", "").slice(-12) } as T;
    things.set(added.id, added);
    return added;
  };
  const isContainer = (thing: Thing): thing is Container => thing.kind === "container";
  const containers = () => [...things.values()].filter(isContainer);
  const named = (kind: Kind, name: string) =>
    [...things.values()].find(
      (thing) => thing.kind === kind && (thing.name === name || thing.id === name),
    );

  const own = (by: string, kind: Kind, name: string, use: string) => {
    const thing = named(kind, name) ?? refuse(`No such ${kind}: ${name}`);
    if (thing.by !== by) trespasses.push(`${by} would ${use} ${kind} ${thing.name} of ${thing.by}`);
    return thing;
  };
  const container = (by: string, name: string, use: string) => {
    const found = own(by, "container", name, use);
    return isContainer(found) ? found : refuse(`${name} is no container`);
  };
  const refuse = (message: string): never => {
    throw new RefusedError(message);
  };

  const stop = (stopped: Container, exitCode: number) => {
    stopped.status = "exited";
    stopped.exitCode = exitCode;
    void stopped.server?.stop();
  };

  function removeContainer(removed: Container, withVolume: boolean): void {
    if (removed.status === "running") stop(removed, 137);
    things.delete(removed.id);
    if (withVolume && removed.volume) things.delete(removed.volume.id);
  }

  function serve(started: Container, published: string): void {
    const by = runs.get(started.by);
    let firstAskedAt: number | undefined;
    const [hostname = "", port = ""] = published.split(":");
    const reaches = (variable: string) => {
      const value = started.env.find((entry) => entry.startsWith(`${variable}=`)) ?? "";
      return containers().some(
        ({ name, network, status }) =>
          status === "running" && network === started.network && value.includes(name),
      );
    };
    const isServer = started.image.includes("server");
    const { late, serverDiesAfter } = (isServer && by?.trouble) || {};
    try {
      started.server = Bun.serve({
        hostname,
        port: Number(port),
        async fetch(request) {
          const { pathname } = new URL(request.url);
          if (late?.path === pathname) {
            firstAskedAt ??= Date.now();
            await Bun.sleep(firstAskedAt + late.ms - Date.now());
          }
          if (by && isServer && (by.answers += 1) === serverDiesAfter) stop(started, 1);
          const down = ["postgres", "redis"].find(
            (service) => !reaches(service === "redis" ? "REDIS_HOST" : "DATABASE_URL"),
          );
          return answer(pathname, down ? `${down} unavailable` : "ok");
        },
      });
    } catch {
      refuse(`Bind for ${published} failed: port is already allocated`);
    }
  }

  function start(by: string, args: readonly string[]): string {
    const { all, one, has, rest } = parse("run", args);
    const [image = ""] = rest;
    const trouble = runs.get(by)?.trouble;
    const network = one("--network");
    const name = one("--name") ?? `unnamed-${things.size}`;
    if (network) own(by, "network", network, "join");
    if (/^(?!postgres:|redis:|cgr\.dev\/)/.test(image) && !named("image", image)) {
      refuse(`Unable to find image '${image}' locally`);
    }
    if (named("container", name)) refuse(`Conflict. The container name "/${name}" is in use`);
    const labels = all("--label");
    const keepsData = /^(?:postgres|redis):|\/minio:/.test(image);
    const started = add<Container>({
      kind: "container",
      name,
      by,
      labels,
      network,
      image,
      env: all("-e"),
      volume: keepsData ? add({ kind: "volume", name: `${name}-data`, by, labels }) : undefined,
      status: "created",
      exitCode: 0,
    });
    const [published] = all("-p");
    if (published) serve(started, published.replace(/:\d+$/, ""));
    started.status = "running";
    const job = image.includes("db-push") || image.includes("minio-client");
    if (job) stop(started, image.includes("db-push") && trouble?.dbPushFails ? 1 : 0);
    if (image.includes("server") && trouble?.serverDiesAfter === 0) stop(started, 1);
    const { exitCode } = started;
    if (has("--rm")) removeContainer(started, true);
    if (!has("-d") && exitCode !== 0) refuse(`${name} exited with code ${exitCode}`);
    return has("-d") ? started.id : "";
  }

  function build(by: string, args: readonly string[]): string {
    const { all, one } = parse("build", args);
    const name = one("-t") ?? "";
    const old = named("image", name);
    if (old) things.delete(own(by, "image", name, "replace").id);
    const env = all("--build-arg").map((entry) => entry.replace(/^SOURCE_COMMIT=/, "BUILD_ID="));
    add({ kind: "image", name, by, labels: [...all("--label"), ...env] });
    return "";
  }

  function list(kind: Kind, command: string, args: readonly string[]): string {
    const filters = parse(command, args).all("--filter");
    const matches = (thing: Thing) =>
      filters.every((filter) => {
        const [by = "", wanted = ""] = filter.split(/[=](.*)/s);
        if (by === "label") return thing.labels.includes(wanted);
        if (by === "name") return new RegExp(wanted).test(thing.name);
        return new Bun.Glob(wanted).match(thing.name);
      });
    return [...things.values()]
      .filter((thing) => thing.kind === kind && matches(thing))
      .map(({ id }) => id)
      .join("\n");
  }

  function inspect(by: string, args: readonly string[]): string {
    const { one, rest } = parse("inspect", args);
    const { status, exitCode, image } = container(by, rest[0] ?? "", "inspect");
    switch (one("-f")) {
      case "{{.State.Status}}":
        return status;
      case "{{.State.Running}}":
        return String(status === "running");
      case "{{.State.ExitCode}}":
        return String(exitCode);
      case "{{range .Config.Env}}{{println .}}{{end}}":
        return named("image", image)?.labels.join("\n") ?? "";
      default:
        return refuse(
          `the stand-in cannot print ${one("-f")}. Teach it to in ${import.meta.path}.`,
        );
    }
  }

  async function copy(by: string, [from = "", to = ""]: readonly string[]): Promise<string> {
    const { image } = container(by, from.split(":")[0] ?? "", "copy from");
    const env = named("image", image)?.labels ?? [];
    const buildId = env.find((entry) => entry.startsWith("BUILD_ID="))?.slice(9) ?? "";
    const html = `<meta name="build-id" content="${buildId}">`;
    await Bun.write(path.join(to, "index.html"), html);
    await Bun.write(path.join(to, "home.html"), html);
    const inlined = env.filter((entry) => entry.startsWith("VITE_"));
    await Bun.write(path.join(to, "assets/app-1a2b3c.js"), JSON.stringify(inlined));
    return "";
  }

  function exec(by: string, args: readonly string[]): string {
    const [name = "", program] = parse("exec", args).rest;
    const { status } = container(by, name, "run a command in");
    if (status !== "running") refuse(`container ${name} is not running`);
    if (program === "psql") return "31";
    return program === "redis-cli" ? "PONG" : "";
  }

  function remove(by: string, kind: Kind, names: readonly string[], withVolume: boolean): string {
    for (const name of names) {
      const removed = own(by, kind, name, "remove");
      const used = containers().some(
        ({ image, network, status }) =>
          (kind === "network" && network === removed.name) ||
          (kind === "image" && image === removed.name && status === "running"),
      );
      if (used) refuse(`${kind} ${removed.name} is in use`);
      if (isContainer(removed)) removeContainer(removed, withVolume);
      else things.delete(removed.id);
    }
    return names.join("\n");
  }

  async function docker(by: string, args: readonly string[]): Promise<string> {
    const [first = "", ...afterFirst] = args;
    const [second = "", ...afterSecond] = afterFirst;
    const command = first === "network" ? `network ${second}` : first;
    const rest = first === "network" ? afterSecond : afterFirst;
    switch (command) {
      case "info":
        return "";
      case "build":
        return build(by, rest);
      case "run":
        return start(by, rest);
      case "exec":
        return exec(by, rest);
      case "inspect":
        return inspect(by, rest);
      case "cp":
        return copy(by, rest);
      case "logs":
        container(by, parse("logs", rest).rest[0] ?? "", "read the logs of");
        return '{"environment":"production"}';
      case "port": {
        const { server } = container(by, rest[0] ?? "", "find the port of");
        return server ? `${server.hostname}:${server.port}` : refuse("no public port");
      }
      case "ps":
        return list("container", "ps", rest);
      case "images":
        return list("image", "images", rest);
      case "network ls":
        return list("network", "network ls", rest);
      case "network create": {
        const { all, rest: names } = parse(command, rest);
        const [name = ""] = names;
        if (named("network", name)) refuse(`network with name ${name} already exists`);
        return add({ kind: "network", name, by, labels: all("--label") }).id;
      }
      case "rm": {
        const { rest: names, has } = parse("rm", rest);
        return remove(by, "container", names, has("-fv") || has("-v"));
      }
      case "rmi":
        return remove(by, "image", parse("rmi", rest).rest, false);
      case "network rm":
        return remove(by, "network", rest, false);
      default:
        return refuse(`the stand-in has no docker ${command}. Teach it to in ${import.meta.path}.`);
    }
  }

  function nextTurn(): void {
    const [longest] = waiting;
    if (!longest || waiting.size < takingTurns.size) return;
    const [by, goOn] = longest;
    waiting.delete(by);
    goOn();
  }

  const socket = Bun.serve({
    unix: path.join(folder, "socket"),
    async fetch(request) {
      const by = decodeURIComponent(new URL(request.url).pathname.slice(1));
      const body = await request.text();
      const args = body.split("\0").slice(0, -1);
      if (takingTurns.has(by)) {
        const turn = Promise.withResolvers<null>();
        waiting.set(by, () => turn.resolve(null));
        nextTurn();
        await turn.promise;
      }
      let reply: string;
      try {
        reply = `0:${await docker(by, args)}`;
      } catch (error) {
        if (!(error instanceof RefusedError)) throw error;
        reply = `1:Error response from daemon: ${error.message}`;
      }
      const asking = runs.get(by);
      if (asking && (asking.commands += 1) === asking.trouble.interrupted?.at) asking.interrupt();
      return new Response(reply);
    },
  });

  async function run(
    by: string,
    command: readonly string[],
    options: { readonly env?: Readonly<Record<string, string>>; readonly trouble?: Trouble } = {},
  ) {
    const { env = {}, trouble = {} } = options;
    if (trouble.takesTurns) takingTurns.add(by);
    const temporary = path.join(folder, "tmp", encodeURIComponent(by));
    await mkdir(temporary, { recursive: true });
    const child = Bun.spawn([...command], {
      env: {
        ...process.env,
        PATH: `${path.join(folder, "bin")}:${process.env.PATH}`,
        STAND_IN: folder,
        STAND_IN_RUN: encodeURIComponent(by),
        TMPDIR: temporary,
        ...env,
      },
      detached: true,
      stdout: "pipe",
      stderr: "pipe",
    });
    const counted: Run = {
      trouble,
      interrupt: () => process.kill(-child.pid, trouble.interrupted?.by),
      commands: 0,
      answers: 0,
    };
    runs.set(by, counted);
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    takingTurns.delete(by);
    nextTurn();
    const files = [...new Bun.Glob("**").scanSync({ cwd: temporary, onlyFiles: false })];
    const { commands, answers } = counted;
    const passed = code === 0;
    // The script's own message blames the image, but here the image is this file.
    const hint = passed
      ? ""
      : `\nIf the script now asks its server something new, teach \`answer\` in ${import.meta.path} to answer it.\n`;
    return { passed, output: `${stdout}${stderr}${hint}`, files, commands, answers };
  }

  return {
    folder,
    trespasses,
    run,
    /** Something that was there before any run. */
    put(kind: Kind, name: string, labels: readonly string[] = []): void {
      const thing = { name, by: OPERATOR, labels };
      if (kind === "container") {
        add<Container>({
          ...thing,
          kind,
          network: undefined,
          env: [],
          image: "",
          volume: undefined,
          status: "running",
          exitCode: 0,
        });
      } else add({ ...thing, kind });
    },
    /** What a run left behind, or with no name what the operator still has. */
    madeBy: (by = OPERATOR) =>
      [...things.values()]
        .filter((thing) => thing.by === by)
        .map(({ kind, name }) => `${kind} ${name}`)
        .toSorted(),
    async close(): Promise<void> {
      for (const { server } of containers()) await server?.stop(true);
      await socket.stop(true);
      await rm(folder, { recursive: true, force: true });
    },
  };
}
