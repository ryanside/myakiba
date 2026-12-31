import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { SQL } from "bun";
import { Elysia } from "elysia";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../test/database";
import "../../test/session";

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
const BUN_POOL_SIZE = 10;
const holdAllButOneConnection = () =>
  Promise.all(
    Array.from({ length: BUN_POOL_SIZE - 1 }, () =>
      db.$client.reserve({ signal: AbortSignal.timeout(5000) }),
    ),
  );
const makeReadsWaitForPauseLock = async (table: string) => {
  await db.execute(`ALTER TABLE "${table}" RENAME TO "${table}_rows"`);
  await db.execute(
    `CREATE VIEW "${table}" AS SELECT * FROM "${table}_rows" WHERE pg_advisory_xact_lock_shared(${pauseLock})::text = ''`,
  );
};
const readWithoutWaiting = async (table: string) => {
  await db.execute(`DROP VIEW "${table}"`);
  await db.execute(`ALTER TABLE "${table}_rows" RENAME TO "${table}"`);
};

const releaseId = "00000000-0000-4000-8000-000000000001";
const ofOrder2 = { userId, itemId: "item-1", orderId: "order-2", releaseId } as const;
const c2 = { ...ofOrder2, id: "c-2", createdAt: new Date("2026-01-01T00:00:00Z") };
const c3 = { ...ofOrder2, id: "c-3", createdAt: new Date("2026-02-01T00:00:00Z") };

beforeEach(async () => {
  await db.delete(authSchema.user);
  await db.insert(authSchema.user).values({
    id: userId,
    name: "Ryan",
    email: "r@example.com",
    username: "ryan",
  });
  await db.insert(item).values({ id: "item-1", ownerId: userId, externalId: 101, title: "Miku" });
  await db
    .insert(item_release)
    .values({ id: releaseId, itemId: "item-1", date: "2026-01-01", datePrecision: "day" });
  await makeReadsWaitForPauseLock("item_release");
});

afterEach(() => readWithoutWaiting("item_release"));

test("a delete committed while a page is read leaves its rows and totals in agreement", async () => {
  await db.insert(order).values({ id: "order-1", userId, title: "AmiAmi" });
  await db.insert(collection).values({
    id: "c-1",
    userId,
    itemId: "item-1",
    orderId: "order-1",
    releaseId,
  });

  const controller = new SQL({ url: process.env.DATABASE_URL, max: 1 });
  const held = await holdAllButOneConnection();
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

test("a page past the end with no new rows reads its totals in one more statement, without a transaction", async () => {
  await db.insert(order).values({ id: "order-2", userId, title: "HLJ" });
  await db.insert(collection).values([c2, c3]);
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
  {
    path: "/api/orders/order-2/items/ids?sort=releaseDate",
    rows: [c2, c3],
    ids: ["c-3", "c-2"],
    deleted: "c-3",
  },
  { path: "/api/collection/ids?sort=releaseDate", rows: [c2], ids: ["c-2"], deleted: "c-2" },
])(
  "$path answers a row deleted while it is read both as an id and as a first row",
  async ({ path, rows, ids, deleted }) => {
    await db.insert(order).values({ id: "order-2", userId, title: "HLJ" });
    await db.insert(collection).values([...rows]);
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

const answerDuring = async (path: string, write: string) => {
  const controller = new SQL({ url: process.env.DATABASE_URL, max: 1 });
  const held = await holdAllButOneConnection();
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
  beforeEach(async () => {
    await db.insert(item).values({ id: "item-2", ownerId: userId, externalId: 102, title: "Rin" });
    await db.insert(wishlistItem).values({ id: "w-1", userId, itemId: "item-1", position: 0 });
    await db.insert(list).values({ id: "list-1", userId, title: "Favorites", position: 0 });
    await db
      .insert(listMember)
      .values({ id: "m-1", listId: "list-1", userId, itemId: "item-1", position: 0 });
    await makeReadsWaitForPauseLock("list_member");
  });
  afterEach(() => readWithoutWaiting("list_member"));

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
  beforeEach(async () => {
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
    await db.insert(order).values({ id: "order-3", userId, title: "Solaris", paid: true });
    await db.insert(collection).values({
      id: "c-4",
      userId,
      itemId: "item-3",
      orderId: "order-3",
      shop: "AmiAmi",
      price: 500,
    });
    await makeReadsWaitForPauseLock("order");
  });
  afterEach(() => readWithoutWaiting("order"));

  test.each([
    { section: "shops", name: "AmiAmi" },
    { section: "scales", name: "1/7" },
    { section: "artists", name: "Artist A" },
  ])(
    "$section",
    async ({ section, name }) => {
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
    },
    15_000,
  );
});
