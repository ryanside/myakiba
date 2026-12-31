import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { initLogger } from "evlog";
import { createTestDatabase } from "../../test/database";

initLogger({ enabled: false });

await mock.module("@myakiba/redis/client", () => ({ redis: { ping: async () => "PONG" } }));
const db = await createTestDatabase();
const { customPlanDb } = await import("@myakiba/db/client");
const { unavailableDependencies } = await import("./health");
const { publicRoutes } = await import("../boundary/public-routes");

const mocks: { mockRestore: () => void }[] = [];
afterEach(() => {
  for (const spy of mocks.splice(0)) spy.mockRestore();
});

const refuse = (pool: typeof db) => {
  mocks.push(
    spyOn(pool.$client, "unsafe").mockImplementation(() => {
      throw new Error("too many connections");
    }),
  );
};

const POOLS = [
  ["shared", db, customPlanDb],
  ["custom", customPlanDb, db],
] as const;

test.each(POOLS)("a server whose %s pool refuses is not ready", async (_name, pool) => {
  expect(await unavailableDependencies()).toEqual([]);
  refuse(pool);

  expect(await unavailableDependencies()).toEqual(["postgres"]);
});

test("a server whose pools both refuse names postgres once", async () => {
  refuse(db);
  refuse(customPlanDb);

  expect(await unavailableDependencies()).toEqual(["postgres"]);
});

test.each(POOLS)(
  "a stalled %s pool holds one probe while the other refuses",
  async (_name, stalled, refusing) => {
    const stall = Promise.withResolvers<never>();
    const probes = spyOn(stalled.$client, "unsafe").mockImplementation(
      () => stall.promise as never,
    );
    mocks.push(probes);
    refuse(refusing);

    await Promise.all([unavailableDependencies(), Bun.sleep(20).then(unavailableDependencies)]);

    expect(probes).toHaveBeenCalledTimes(1);
    stall.reject(new Error("released"));
    await Bun.sleep(0);
  },
);

test("no cache may keep a health answer, whether the server is ready or not", async () => {
  const health = async () => {
    const response = await publicRoutes.handle(new Request("http://localhost/health"));
    return [response.status, response.headers.get("cache-control")];
  };
  expect(await health()).toEqual([200, "no-store"]);
  refuse(db);
  expect(await health()).toEqual([503, "no-store"]);
});
