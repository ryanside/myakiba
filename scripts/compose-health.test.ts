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
  expect(
    probes,
    "Give every healthcheck in docker-compose.production.yml a start_period and start_interval: 1s, and list a new service here. Without the interval Docker waits 5 s before it first asks a new container for its health, and the site is down for those seconds on each deploy.",
  ).toEqual([
    ["postgres", "1s", true],
    ["redis", "1s", true],
    ["server", "1s", true],
  ]);
});
