import { beforeAll, describe, expect, mock, spyOn, test } from "bun:test";
import { SQL } from "bun";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../test/database";

const {
  collection,
  entry,
  entry_to_item,
  item,
  item_release,
  list,
  listMember,
  order,
  wishlistItem,
} = figureSchema;

initLogger({ enabled: false });

await mock.module("@myakiba/auth/server", () => ({
  auth: {
    handler: () => new Response(null, { status: 404 }),
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get("x-test-user");
        return id ? { user: { id }, session: { id: `session-${id}` } } : null;
      },
    },
  },
}));

const db = await createTestDatabase();
const { default: ordersRouter } = await import("./orders/index");
const { default: collectionRouter } = await import("./collection/index");
const { default: listsRouter } = await import("./lists/index");
const { default: wishlistRouter } = await import("./wishlist/index");
const { default: analyticsRouter } = await import("./analytics/index");
const app = new Elysia({ prefix: "/api" })
  .use(ordersRouter)
  .use(collectionRouter)
  .use(listsRouter)
  .use(wishlistRouter)
  .use(analyticsRouter);

const userId = "user-1";
const pauseLock = 984_149;
/** Every read of the table then waits for the pause lock, after its statement took a snapshot. */
const pauseReadsOf = async (table: string) => {
  await db.execute(`ALTER TABLE "${table}" RENAME TO "${table}_rows"`);
  await db.execute(
    `CREATE VIEW "${table}" AS SELECT * FROM "${table}_rows" WHERE pg_advisory_xact_lock_shared(${pauseLock})::text = ''`,
  );
};

test("a delete committed while a page is read leaves its rows and totals in agreement", async () => {
  await db.insert(authSchema.user).values({
    id: userId,
    name: "Ryan",
    email: "r@example.com",
    username: "ryan",
  });
  await db.insert(item).values({ id: "item-1", ownerId: userId, externalId: 101, title: "Miku" });
  await db.insert(item_release).values({
    id: "00000000-0000-4000-8000-000000000001",
    itemId: "item-1",
    date: "2026-01-01",
    datePrecision: "day",
  });
  await db.insert(order).values({ id: "order-1", userId, title: "AmiAmi" });
  await db.insert(collection).values({
    id: "c-1",
    userId,
    itemId: "item-1",
    orderId: "order-1",
    releaseId: "00000000-0000-4000-8000-000000000001",
  });
  await pauseReadsOf("item_release");

  const controller = new SQL({ url: process.env.DATABASE_URL, max: 1 });
  // The pool keeps one free connection, so a second statement of the request queues behind the first.
  const held = await Promise.all(
    Array.from({ length: 9 }, () => db.$client.reserve({ signal: AbortSignal.timeout(5000) })),
  );
  await controller`select pg_advisory_lock(${pauseLock})`;
  try {
    const response = app.handle(
      new Request("http://localhost/api/orders/order-1/items", {
        headers: { "x-test-user": userId },
      }),
    );
    let paused = false;
    for (let attempt = 0; attempt < 100 && !paused; attempt++) {
      const waiting =
        await controller`select pid from pg_stat_activity where datname = current_database() and wait_event = 'advisory'`;
      paused = waiting.length > 0;
      if (!paused) await Bun.sleep(20);
    }
    expect(paused).toBe(true);
    await controller`delete from collection where id = 'c-1'`;
    await controller`select pg_advisory_unlock(${pauseLock})`;

    const answered = await response;
    const body = (await answered.json()) as {
      items: { id: string }[];
      totalCount: number;
    };
    expect({
      ids: body.items.map((row) => row.id),
      totalCount: body.totalCount,
    }).toEqual({ ids: ["c-1"], totalCount: 1 });
  } finally {
    await controller`select pg_advisory_unlock_all()`;
    await Promise.all(held.map((connection) => connection.release()));
    await controller.close();
  }
}, 15_000);

test("an insert committed while a page past the end is read makes the re-read return the page it reaches", async () => {
  // Runs after the test above, so item_release is already the view that waits for the pause lock.
  await db.insert(order).values({ id: "order-2", userId, title: "HLJ" });
  await db.insert(collection).values({
    id: "c-2",
    userId,
    itemId: "item-1",
    orderId: "order-2",
    releaseId: "00000000-0000-4000-8000-000000000001",
    createdAt: new Date("2026-01-01T00:00:00Z"),
  });

  const controller = new SQL({ url: process.env.DATABASE_URL, max: 1 });
  const transactions = spyOn(db, "transaction");
  await controller`select pg_advisory_lock(${pauseLock})`;
  try {
    const response = app.handle(
      new Request("http://localhost/api/orders/order-2/items?limit=1&offset=1", {
        headers: { "x-test-user": userId },
      }),
    );
    let paused = false;
    for (let attempt = 0; attempt < 100 && !paused; attempt++) {
      const waiting =
        await controller`select pid from pg_stat_activity where datname = current_database() and wait_event = 'advisory'`;
      paused = waiting.length > 0;
      if (!paused) await Bun.sleep(20);
    }
    expect(paused).toBe(true);
    await controller`insert into collection (id, user_id, item_id, order_id, release_id, tags, created_at) values ('c-3', ${userId}, 'item-1', 'order-2', '00000000-0000-4000-8000-000000000001', '{}', '2026-02-01T00:00:00Z')`;
    await controller`select pg_advisory_unlock(${pauseLock})`;

    const answered = await response;
    const body = (await answered.json()) as {
      items: { id: string }[];
      totalCount: number;
    };
    expect({
      ids: body.items.map((row) => row.id),
      totalCount: body.totalCount,
    }).toEqual({ ids: ["c-2"], totalCount: 2 });
    expect(transactions).not.toHaveBeenCalled();
  } finally {
    transactions.mockRestore();
    await controller`select pg_advisory_unlock_all()`;
    await controller.close();
  }
}, 15_000);

test("a page past the end with no new rows reads its totals in one more statement, without a transaction", async () => {
  const transactions = spyOn(db, "transaction");
  try {
    const response = await app.handle(
      new Request("http://localhost/api/orders/order-2/items?limit=1&offset=5", {
        headers: { "x-test-user": userId },
      }),
    );
    expect(await response.json()).toEqual({ items: [], totalCount: 2 });
    expect(transactions).not.toHaveBeenCalled();
  } finally {
    transactions.mockRestore();
  }
});

test.each([
  { path: "/api/orders/order-2/items/ids?sort=releaseDate", ids: ["c-3", "c-2"], deleted: "c-3" },
  { path: "/api/collection/ids?sort=releaseDate", ids: ["c-2"], deleted: "c-2" },
])(
  "$path answers a row deleted while it is read both as an id and as a first row",
  async ({ path, ids, deleted }) => {
    const controller = new SQL({ url: process.env.DATABASE_URL, max: 1 });
    await controller`select pg_advisory_lock(${pauseLock})`;
    try {
      const response = app.handle(
        new Request(`http://localhost${path}`, { headers: { "x-test-user": userId } }),
      );
      let paused = false;
      for (let attempt = 0; attempt < 100 && !paused; attempt++) {
        const waiting =
          await controller`select pid from pg_stat_activity where datname = current_database() and wait_event = 'advisory'`;
        paused = waiting.length > 0;
        if (!paused) await Bun.sleep(20);
      }
      expect(paused).toBe(true);
      await controller`delete from collection where id = ${deleted}`;
      await controller`select pg_advisory_unlock(${pauseLock})`;

      const answered = await response;
      const body = (await answered.json()) as {
        ids: string[];
        head: { id: string }[];
        totalCount: number;
      };
      expect({
        ids: body.ids,
        head: body.head.map((row) => row.id),
        totalCount: body.totalCount,
      }).toEqual({ ids: [...ids], head: [...ids], totalCount: ids.length });
    } finally {
      await controller`select pg_advisory_unlock_all()`;
      await controller.close();
    }
  },
  15_000,
);

/** What the path answers when `write` commits while its first statement still reads. */
const answerDuring = async (path: string, write: string) => {
  const controller = new SQL({ url: process.env.DATABASE_URL, max: 1 });
  // The pool keeps one free connection, so a second statement of the request queues behind the first.
  const held = await Promise.all(
    Array.from({ length: 9 }, () => db.$client.reserve({ signal: AbortSignal.timeout(5000) })),
  );
  await controller`select pg_advisory_lock(${pauseLock})`;
  try {
    const response = app.handle(
      new Request(`http://localhost${path}`, {
        headers: { "x-test-user": userId },
      }),
    );
    let paused = false;
    for (let attempt = 0; attempt < 100 && !paused; attempt++) {
      const waiting =
        await controller`select pid from pg_stat_activity where datname = current_database() and wait_event = 'advisory'`;
      paused = waiting.length > 0;
      if (!paused) await Bun.sleep(20);
    }
    expect(paused).toBe(true);
    await controller.unsafe(write);
    await controller`select pg_advisory_unlock(${pauseLock})`;
    const answered = await response;
    return await answered.json();
  } finally {
    await controller`select pg_advisory_unlock_all()`;
    await Promise.all(held.map((connection) => connection.release()));
    await controller.close();
  }
};

describe("the rows and the total of one moment while another tab adds a row", () => {
  beforeAll(async () => {
    await db.insert(item).values({ id: "item-2", ownerId: userId, externalId: 102, title: "Rin" });
    await db.insert(wishlistItem).values({ id: "w-1", userId, itemId: "item-1", position: 0 });
    await db.insert(list).values({ id: "list-1", userId, title: "Favorites", position: 0 });
    await db
      .insert(listMember)
      .values({ id: "m-1", listId: "list-1", userId, itemId: "item-1", position: 0 });
    await pauseReadsOf("list_member");
  });

  test.each([
    {
      path: "/api/wishlist?limit=50&offset=0&today=2026-01-01",
      write: `insert into wishlist_item (id, user_id, item_id, position) values ('w-2', '${userId}', 'item-2', 1)`,
      id: "w-1",
    },
    {
      path: "/api/lists?limit=50&offset=0",
      write: `insert into list (id, user_id, title, position) values ('list-2', '${userId}', 'Grails', 1)`,
      id: "list-1",
    },
  ])(
    "$path",
    async ({ path, write, id }) => {
      const body = (await answerDuring(path, write)) as {
        items: { id: string }[];
        totalCount: number;
      };
      expect({ ids: body.items.map((row) => row.id), totalCount: body.totalCount }).toEqual({
        ids: [id],
        totalCount: 1,
      });
    },
    15_000,
  );
});

describe("an Analytics section's rows and totals of one moment while another tab adds an item", () => {
  beforeAll(async () => {
    const figures = [
      { id: "item-3", scale: "1/7", artist: "Artist A" },
      { id: "item-4", scale: "1/8", artist: "Artist B" },
    ];
    await db.insert(item).values(
      figures.map(({ id, scale }, index) => ({
        id,
        ownerId: userId,
        externalId: 103 + index,
        title: id,
        category: "Prepainted" as const,
        scale,
      })),
    );
    await db.insert(entry).values(
      figures.map(({ artist }) => ({
        id: artist,
        ownerId: userId,
        name: artist,
        category: "Artists",
      })),
    );
    await db
      .insert(entry_to_item)
      .values(figures.map(({ id, artist }) => ({ ownerId: userId, itemId: id, entryId: artist })));
    await db.delete(collection);
    await db.insert(order).values({ id: "order-3", userId, title: "Solaris", paid: true });
    await db.insert(collection).values({
      id: "c-4",
      userId,
      itemId: "item-3",
      orderId: "order-3",
      shop: "AmiAmi",
      price: 500,
    });
    await pauseReadsOf("order");
  });

  test.each([
    { section: "shops", name: "AmiAmi" },
    { section: "scales", name: "1/7" },
    { section: "artists", name: "Artist A" },
  ])(
    "$section",
    async ({ section, name }) => {
      try {
        const { analytics } = (await answerDuring(
          `/api/analytics/${section}`,
          `insert into collection (id, user_id, item_id, shop, price, tags) values ('c-5', '${userId}', 'item-4', 'HLJ', 700, '{}')`,
        )) as {
          analytics: {
            rows: { name: string }[];
            totalCount: number;
            kpis: Record<string, number>;
          };
        };
        expect({ ...analytics, rows: analytics.rows.map((row) => row.name) }).toEqual({
          rows: [name],
          totalCount: 1,
          kpis: { uniqueCount: 1, totalItemCount: 1, totalSpent: 500, averageSpent: 500 },
        });
      } finally {
        await db.delete(collection).where(eq(collection.id, "c-5"));
      }
    },
    15_000,
  );
});
