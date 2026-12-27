import { createHmac } from "node:crypto";
import { SQL } from "bun";
import { toDateOnlyString } from "../../packages/utils/src/date-only";

/** One read of the API as one collector. `endpoint` groups the paths that share a route. */
export type Path = { readonly endpoint: string; readonly user: string; readonly path: string };

const TIERS = [
  { upTo: 0.03, from: 1, count: 3 },
  { upTo: 0.2, from: 4, count: 10 },
  { upTo: 0.7, from: 14, count: 100 },
  { upTo: 1, from: 114, count: 300 },
] as const;

/** A fixed sequence of numbers in [0, 1), so every run asks for the same paths in the same order. */
function sequence(seed: string) {
  let calls = 0;
  return () => Number(Bun.hash(`${seed}-${calls++}`) % 1_000_003n) / 1_000_003;
}

export const userId = (n: number) => `perfuser${String(n).padStart(4, "0")}`;

type Known = {
  readonly orders: readonly string[];
  readonly collection: readonly string[];
  readonly items: readonly {
    readonly id: string;
    readonly external: number;
    readonly title: string;
  }[];
  readonly lists: readonly string[];
  readonly entries: readonly {
    readonly id: string;
    readonly name: string;
    readonly category: string;
  }[];
  readonly shops: readonly string[];
  readonly ordered: readonly { readonly order: string; readonly items: readonly string[] }[];
};

/** Up to 60 ids of each record a user has, spread over all of theirs. */
async function knownRecords(db: SQL): Promise<Map<string, Known>> {
  const rows = await db`
    SELECT u.id,
      ARRAY(SELECT id FROM "order" WHERE user_id = u.id ORDER BY md5(id) LIMIT 60) AS orders,
      ARRAY(SELECT id FROM collection WHERE user_id = u.id ORDER BY md5(id) LIMIT 120) AS collection,
      (SELECT json_agg(i) FROM (SELECT id, external_id AS external, title FROM item WHERE owner_id = u.id ORDER BY md5(id) LIMIT 60) i) AS items,
      ARRAY(SELECT id FROM list WHERE user_id = u.id ORDER BY md5(id) LIMIT 40) AS lists,
      (SELECT json_agg(e) FROM (SELECT id, name, category FROM entry WHERE owner_id = u.id ORDER BY md5(id) LIMIT 120) e) AS entries,
      ARRAY(SELECT DISTINCT shop FROM "order" WHERE user_id = u.id AND shop <> '' ORDER BY shop) AS shops,
      (SELECT json_agg(o) FROM (SELECT order_id AS order, (array_agg(id ORDER BY md5(id)))[1:100] AS items FROM collection WHERE user_id = u.id AND order_id IS NOT NULL GROUP BY order_id ORDER BY md5(order_id) LIMIT 40) o) AS ordered
    FROM "user" u`;
  return new Map(rows.map(({ id, ...known }: { id: string } & Known) => [id, known]));
}

const SECTIONS = {
  artists: "Artists",
  characters: "Characters",
  origins: "Origins",
  companies: "Companies",
  classifications: "Classifications",
  materials: "Materials",
  "section-entries": "Events",
} as const;

type Draw = {
  readonly known: Known;
  /** One value of a list, the same one on every run. */
  readonly one: <T>(values: readonly T[]) => T;
  readonly slice: <T>(values: readonly T[], count: number) => readonly T[];
  readonly month: (
    back: number,
    ahead: number,
  ) => { readonly month: number; readonly year: number };
  readonly today: string;
};

const query = (values: Readonly<Record<string, string | number | undefined>>) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
};

const ORDER_SORTS = [
  "manual",
  "manual",
  "manual",
  "releaseDate",
  "total",
  "orderDate",
  "title",
  "shop",
];
const COLLECTION_SORTS = [
  "manual",
  "manual",
  "manual",
  "itemTitle",
  "price",
  "collectionDate",
  "releaseDate",
  "score",
];
const SEARCHES = [
  "Miku",
  "saber",
  "bunny",
  "Nakano",
  "sa",
  "kimono",
  "racing",
  "1/7",
  "Rem",
  "forger",
  "wedding",
  "zz",
];
const EMPTY_ID = "nothing";

const maybe = <T>(draw: Draw, value: T) => draw.one([value, undefined, undefined, undefined]);

function sectionMatch(draw: Draw) {
  const section = draw.one([...Object.keys(SECTIONS), "shops", "scales"]);
  if (section === "shops") return { section, match: draw.one(draw.known.shops) ?? "AmiAmi" };
  if (section === "scales") return { section, match: draw.one(["1/7", "1/8", "1/4", "n/a"]) };
  const category = SECTIONS[section as keyof typeof SECTIONS];
  const entries = draw.known.entries.filter((entry) => entry.category === category);
  return { section, match: draw.one(entries)?.id ?? EMPTY_ID };
}

function expenseFilters(draw: Draw) {
  const { year } = draw.month(24, 0);
  const dated = draw.one([true, false]);
  return {
    dateStart: dated ? `${year}-01-01` : undefined,
    dateEnd: dated ? `${year}-12-31` : undefined,
    shop: maybe(draw, draw.one(draw.known.shops)),
  };
}

/** Every read-only GET route of the API and how the web app asks for it. */
const ENDPOINTS = {
  "auth.session": () => "/api/auth/get-session",
  "dashboard.overview": () => "/api/dashboard",
  "dashboard.monthly": (d) => `/api/dashboard/monthly${query(d.month(12, 11))}`,
  "dashboard.release-calendar": (d) => `/api/dashboard/release-calendar${query(d.month(1, 11))}`,
  "orders.ids": (d) =>
    `/api/orders/ids${query({ sort: d.one(ORDER_SORTS), order: d.one(["desc", "asc"]), search: maybe(d, d.one(SEARCHES)), status: maybe(d, "Ordered,Shipped"), shop: maybe(d, d.one(d.known.shops)) })}`,
  "orders.rows": (d) => `/api/orders/rows${query({ ids: d.slice(d.known.orders, 50).join(",") })}`,
  "orders.get": (d) => `/api/orders/${d.one(d.known.orders)}`,
  "orders.items": (d) => `/api/orders/${d.one(d.known.orders)}/items`,
  "orders.item-ids": (d) =>
    `/api/orders/${d.one(d.known.orders)}/items/ids${query({ sort: d.one(["manual", "title", "price"]) })}`,
  "orders.item-releases": (d) => `/api/orders/${d.one(d.known.orders)}/item-releases`,
  "collection.ids": (d) =>
    `/api/collection/ids${query({ sort: d.one(COLLECTION_SORTS), order: d.one(["desc", "asc"]), search: maybe(d, d.one(SEARCHES)), category: maybe(d, "Prepainted"), shop: maybe(d, d.one(d.known.shops)), entries: maybe(d, d.one(d.known.entries).id) })}`,
  "collection.rows": (d) =>
    `/api/collection/rows${query({ ids: d.slice(d.known.collection, 100).join(",") })}`,
  "item.get": (d) => `/api/item/${d.one(d.known.items).external}`,
  "item.releases": (d) => `/api/item/${d.one(d.known.items).id}/releases`,
  "item.orders": (d) => `/api/item/${d.one(d.known.items).external}/orders`,
  "item.collection": (d) => `/api/item/${d.one(d.known.items).external}/collection`,
  "search.command": (d) =>
    `/api/search/command${query({ search: d.one([d.one(SEARCHES), d.one(d.known.items).title.slice(0, 8), String(d.one(d.known.items).external).slice(0, 4)]) })}`,
  "search.items": (d) =>
    `/api/search/items${query({ query: d.one([undefined, d.one(SEARCHES), d.one(d.known.items).title.slice(0, 12)]), page: d.one([1, 1, 2, 3]) })}`,
  "search.entries": (d) => `/api/search/entries${query({ search: d.one(SEARCHES), limit: 20 })}`,
  "search.entry-names": (d) =>
    `/api/search/entries/names${query({
      ids: d
        .slice(d.known.entries, 5)
        .map(({ id }) => id)
        .join(","),
    })}`,
  "search.suggested-entries": () => "/api/search/entries/suggested",
  "search.orders": (d) =>
    `/api/search/orders${query({ title: maybe(d, d.one(SEARCHES)), limit: 20 })}`,
  "analytics.overview": () => "/api/analytics",
  "analytics.section": (d) =>
    `/api/analytics/${sectionMatch(d).section}${query({ search: maybe(d, d.one(SEARCHES)), offset: d.one([0, 0, 10]), sort: maybe(d, "totalSpent"), order: "desc" })}`,
  "analytics.section-items": (d) => {
    const { section, match } = sectionMatch(d);
    return `/api/analytics/${section}/items${query({ match })}`;
  },
  "analytics.relationships": (d) => {
    const { section, match } = sectionMatch(d);
    const relatedSection = d.one(
      ["characters", "companies", "artists", "origins", "shops", "scales"].filter(
        (name) => name !== section,
      ),
    );
    return `/api/analytics/${section}/relationships${query({ match, relatedSection })}`;
  },
  "calendar.items": (d) => `/api/calendar${query({ view: "items", ...d.month(6, 11) })}`,
  "calendar.orders": (d) => `/api/calendar${query({ view: "orders", ...d.month(6, 11) })}`,
  "calendar.money": (d) =>
    `/api/calendar/money${query({ ...d.month(6, 11), paid: maybe(d, "false") })}`,
  "calendar.wishlist": (d) => `/api/calendar/wishlist${query(d.month(1, 11))}`,
  "expenses.filter-options": () => "/api/expenses/filter-options",
  "expenses.collection": (d) => `/api/expenses/collection${query(expenseFilters(d))}`,
  "expenses.orders": (d) => `/api/expenses/orders${query(expenseFilters(d))}`,
  "expenses.shipping": (d) => `/api/expenses/shipping${query(expenseFilters(d))}`,
  "expenses.shops": (d) =>
    `/api/expenses/shops${query({ scope: d.one(["collection", "orders", "shipping"]), ...expenseFilters(d) })}`,
  "expenses.shop-expansion": (d) =>
    `/api/expenses/shops/${encodeURIComponent(`shop:${d.one(d.known.shops) ?? "AmiAmi"}`)}/expansion${query({ scope: d.one(["collection", "orders", "shipping"]) })}`,
  "lists.list": (d) => `/api/lists${query({ offset: d.one([0, 0, 25]) })}`,
  "lists.get": (d) => `/api/lists/${d.one(d.known.lists)}`,
  "lists.members": (d) =>
    `/api/lists/${d.one(d.known.lists)}/members${query({ offset: d.one([0, 0, 25]) })}`,
  "wishlist.list": (d) =>
    `/api/wishlist${query({ today: d.today, offset: d.one([0, 0, 25]), releaseStatus: d.one(["all", "all", "upcoming"]) })}`,
  "trash.list": (d) => `/api/trash${query({ offset: d.one([0, 0, 25]) })}`,
  "add.items": (d) =>
    `/api/add/items${query({
      ids: d
        .slice(d.known.items, 20)
        .map(({ id }) => id)
        .join(","),
    })}`,
  "vocabulary.read": () => "/api/vocabulary",
  "settings.account-type": () => "/api/settings/account-type",
  "orders.item-rows": (d) => {
    const { order, items } = d.one(d.known.ordered);
    return `/api/orders/${order}/items/rows${query({ ids: items.join(",") })}`;
  },
} satisfies Readonly<Record<string, (draw: Draw) => string>>;

function monthsAround(random: () => number, now: Date) {
  return (back: number, ahead: number) => {
    const shift = Math.floor(random() * (back + ahead + 1)) - back;
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + shift, 1));
    return { month: day.getUTCMonth() + 1, year: day.getUTCFullYear() };
  };
}

/** `perEndpoint` paths of every endpoint, over users of every size, in one fixed order. */
export async function readPaths(databaseUrl: string, perEndpoint: number): Promise<Path[]> {
  const db = new SQL({ url: databaseUrl, max: 1 });
  const known = await knownRecords(db);
  await db.close();
  const now = new Date();
  return Object.entries(ENDPOINTS).flatMap(([endpoint, write]) => {
    const random = sequence(endpoint);
    const one = <T>(values: readonly T[]) => values[Math.floor(random() * values.length)] as T;
    return Array.from({ length: perEndpoint }, (): Path => {
      const share = random();
      const tier = TIERS.find(({ upTo }) => share < upTo) ?? TIERS[3];
      const user = userId(tier.from + Math.floor(random() * tier.count));
      const records = known.get(user);
      if (!records) throw new Error(`${user} is not in the seeded database`);
      const start = random();
      const draw: Draw = {
        known: records,
        one,
        slice: (values, count) => {
          const from = Math.floor(start * Math.max(1, values.length - count));
          return values.slice(from, from + count);
        },
        month: monthsAround(random, now),
        today: toDateOnlyString(now),
      };
      return { endpoint, user, path: write(draw) };
    });
  });
}

/** Requests the API refuses, each as a signed-in user. */
export const BAD_PATHS: readonly string[] = [
  "/api/dashboard/monthly?month=13&year=2026",
  "/api/dashboard/monthly",
  "/api/orders/ids?sort=nope",
  "/api/orders/ids?overdue=true",
  "/api/orders/rows",
  `/api/orders/${EMPTY_ID}`,
  `/api/orders/${"x".repeat(100)}`,
  `/api/orders/${EMPTY_ID}/items/ids?sort=nope`,
  "/api/collection/ids?paidMin=abc",
  "/api/collection/ids?category=Nope",
  `/api/collection/rows?ids=${Array.from({ length: 101 }, (_, n) => `id${n}`).join(",")}`,
  "/api/item/0",
  "/api/item/abc",
  "/api/item/2000000999",
  "/api/item/2000000999/orders",
  "/api/item/99999999999999",
  "/api/search/command?search=",
  "/api/search/command?search=%25_%5C",
  "/api/search/items?page=0",
  "/api/search/entries",
  "/api/analytics/nope",
  "/api/analytics/shops?limit=100000",
  "/api/analytics/shops/items",
  "/api/analytics/shops/relationships?match=AmiAmi&relatedSection=shops",
  "/api/calendar?view=items&month=0&year=2026",
  "/api/calendar?view=nope&month=1&year=2026",
  "/api/calendar?view=items&month=1&year=9999",
  "/api/expenses/shops?scope=nope",
  "/api/expenses/collection?dateStart=2026-02-31",
  "/api/expenses/shops/nope/expansion?scope=orders",
  `/api/lists/${EMPTY_ID}`,
  `/api/lists/${EMPTY_ID}/members`,
  "/api/wishlist",
  "/api/trash?limit=-1",
  "/api/add/items?ids=",
  "/api/nope",
];

export const AUTH_SECRET = "perf-secret-perf-secret-perf-secret-0001";
const COOKIE = "better-auth.session_token";

const sessionToken = (user: string) => `perftoken${user}`;

/** The signed cookie Better Auth sets at sign-in. */
export function sessionCookie(user: string): string {
  const token = sessionToken(user);
  const signature = createHmac("sha256", AUTH_SECRET).update(token).digest("base64");
  return `${COOKIE}=${encodeURIComponent(`${token}.${signature}`)}`;
}

/** Each collector's own address, as Cloudflare names it, because Better Auth limits requests by address. */
export function clientAddress(user: string) {
  const n = Number(user.replaceAll(/\D/gu, ""));
  return { "cf-connecting-ip": `198.18.${Math.floor(n / 256)}.${n % 256}` };
}

/** Redis commands that sign every user in, as `redis-cli` reads them from a file. */
export function signInCommands(users: readonly string[]): string {
  const at = "2026-01-01T00:00:00.000Z";
  return users
    .map((user) => {
      const token = sessionToken(user);
      const value = JSON.stringify({
        session: {
          id: token,
          token,
          userId: user,
          expiresAt: "2099-01-01T00:00:00.000Z",
          createdAt: at,
          updatedAt: at,
          ipAddress: "",
          userAgent: "",
        },
        user: {
          id: user,
          name: user,
          email: `${user}@example.invalid`,
          emailVerified: true,
          image: null,
          createdAt: at,
          updatedAt: at,
          username: user,
          displayUsername: user,
          normalizedEmail: `${user}@example.invalid`,
          role: "user",
          banned: false,
          banReason: null,
          banExpires: null,
          hasSeenOnboarding: true,
          currency: "USD",
          dateFormat: "MM/DD/YYYY",
        },
      });
      return `SET ${token} '${value}'`;
    })
    .join("\n");
}
