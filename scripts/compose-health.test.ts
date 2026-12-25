import { expect, test } from "bun:test";
import path from "node:path";

type Service = { healthcheck?: { start_period?: string; start_interval?: string } };
const { services }: { services: Record<string, Service> } = Bun.YAML.parse(
  await Bun.file(path.join(import.meta.dir, "../docker-compose.production.yml")).text(),
);

test("Docker asks a starting production service for its health every second", () => {
  const probes = Object.entries(services).flatMap(([service, { healthcheck }]) =>
    healthcheck ? [[service, healthcheck.start_interval, Boolean(healthcheck.start_period)]] : [],
  );
  expect(probes).toEqual([
    ["postgres", "1s", true],
    ["redis", "1s", true],
    ["server", "1s", true],
  ]);
});
