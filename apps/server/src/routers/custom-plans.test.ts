import { expect, spyOn, test } from "bun:test";
import { Elysia } from "elysia";
import { createTestDatabase } from "../../test/database";
import { readAs } from "../../test/read-as";
import "../../test/session";

const db = await createTestDatabase();
const { customPlanDb } = await import("@myakiba/db/client");
const { default: analyticsRouter } = await import("./analytics/index");
const { default: calendarRouter } = await import("./calendar/index");
const { default: dashboardRouter } = await import("./dashboard/index");
const { default: searchRouter } = await import("./search/index");
const { default: vocabularyRouter } = await import("./vocabulary/index");
const app = new Elysia({ prefix: "/api" })
  .use(analyticsRouter)
  .use(calendarRouter)
  .use(dashboardRouter)
  .use(searchRouter)
  .use(vocabularyRouter);

/** How many statements `path` sends to each pool. */
async function sentBy(path: string) {
  const shared = spyOn(db.$client, "unsafe");
  const custom = spyOn(customPlanDb.$client, "unsafe");
  try {
    await readAs(app, "collector", path);
    return { shared: shared.mock.calls.length, custom: custom.mock.calls.length };
  } finally {
    shared.mockRestore();
    custom.mockRestore();
  }
}

test.each([
  ["/analytics", 3],
  ["/analytics/characters", 1],
  ["/dashboard", 7],
  ["/vocabulary", 6],
])(
  "every read of %s gets a plan of its own and a connection of its own",
  async (path, statements) => {
    expect(await sentBy(path)).toEqual({ shared: 0, custom: statements });
    expect(customPlanDb.$client.options.max).toBeGreaterThanOrEqual(statements);
  },
);

test.each([
  ["/analytics/shops/items?match=AmiAmi"],
  ["/calendar?view=items&month=11&year=2026"],
  ["/calendar?view=orders&month=11&year=2026"],
  ["/calendar/months?view=items"],
  ["/dashboard/monthly?month=11&year=2026"],
  ["/search/items?search=miku"],
])("%s keeps to the shared pool", async (path) => {
  const { shared, custom } = await sentBy(path);

  expect(custom).toBe(0);
  expect(shared).toBeGreaterThan(0);
});
