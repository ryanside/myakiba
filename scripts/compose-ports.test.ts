import { expect, test } from "bun:test";
import path from "node:path";

type Port = string | number | { readonly published?: string };
type Compose = { services: Record<string, { ports?: Port[] }> };

const root = path.join(import.meta.dir, "..");
const tracked = await Bun.$`git ls-files ${"*compose*.yml"} ${"*compose*.yaml"}`.cwd(root).text();
const files = tracked.trim().split("\n");

test("every compose file publishes its ports on loopback alone", async () => {
  const exposed = await Promise.all(
    files.map(async (file) => {
      const { services }: Compose = Bun.YAML.parse(await Bun.file(path.join(root, file)).text());
      return Object.values(services)
        .flatMap(({ ports }) => ports ?? [])
        .filter((port) => !String(port).startsWith("127.0.0.1:"))
        .map((port) => [file, port]);
    }),
  );
  expect(files).toContain("packages/db/docker-compose.yml");
  expect(
    exposed.flat(),
    'Write each port as "127.0.0.1:<port>:<port>". Docker publishes any other on every network interface, past host firewalls such as ufw.',
  ).toEqual([]);
});
