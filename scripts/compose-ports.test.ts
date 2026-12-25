import { expect, test } from "bun:test";
import path from "node:path";

type Compose = { services: Record<string, { ports?: string[] }> };

const root = path.join(import.meta.dir, "..");
const tracked = await Bun.$`git ls-files ${"*compose*.yml"} ${"*compose*.yaml"}`.cwd(root).text();
const files = tracked.trim().split("\n");

test("every compose file publishes its ports on loopback alone", async () => {
  const exposed = await Promise.all(
    files.map(async (file) => {
      const { services }: Compose = Bun.YAML.parse(await Bun.file(path.join(root, file)).text());
      return Object.values(services)
        .flatMap(({ ports }) => ports ?? [])
        .filter((port) => !port.startsWith("127.0.0.1:"))
        .map((port) => [file, port]);
    }),
  );
  expect(files).toContain("packages/db/docker-compose.yml");
  expect(exposed.flat()).toEqual([]);
});
