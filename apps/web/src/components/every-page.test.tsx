import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  setSystemTime,
  spyOn,
  test,
} from "bun:test";
import path from "node:path";
import type { JsonValue } from "@myakiba/utils/parse-json";
import type { QueryClient } from "@tanstack/react-query";
import type { AnyRoute } from "@tanstack/react-router";
import { act, cleanup, waitFor } from "@testing-library/react";
import { Glob } from "bun";
import { createQueryClient } from "@/data/client";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { mockViteOnlyChangelog } from "../../test/changelog";
import { collectionItem } from "../../test/collection-item";
import { countByStatus } from "../../test/kanban-columns";
import { order } from "../../test/order";
import { ANSWERS } from "../../test/page-answers";
import { SEARCH_VALUES, searchNames } from "../../test/search-names";

// A formatter keeps the time zone it was made in, so this comes before any page loads.
const realTimeZone = process.env.TZ;
process.env.TZ = "UTC";
await mockViteOnlyChangelog();

const PAGES = path.resolve(import.meta.dir, "../routes/(app)");
const files = [...new Glob("*.tsx").scanSync({ cwd: PAGES })]
  .filter((file) => file !== "route.tsx" && !file.endsWith(".test.tsx"))
  .toSorted();
const PARAMS = new Map([
  ["$sectionName", "shops"],
  ["$externalId", "101"],
  ["$listId", "l1"],
  ["$id", "od-1"],
]);
const pathOf = (file: string) => `/${file.replace(/\.tsx$/u, "").replaceAll(".", "/")}` as const;
const urlOf = (file: string) =>
  pathOf(file).replaceAll(/\$\w+/gu, (param) => {
    const value = PARAMS.get(param);
    if (value === undefined) throw new Error(`Add a value for ${param} to PARAMS.`);
    return value;
  });
const pages = [
  ...files.map((file) => ({ file, url: urlOf(file) })),
  { file: "dashboard.tsx", url: "/dashboard?tab=monthly" },
];

const figure = { image: null, title: "Hatsune Miku" };
const item = collectionItem({ orderId: "od-1", status: "Ordered" });
const owned = { ...order, orderId: "od-2", status: "Owned" as const, itemImages: [] };
const answers = new Map([
  ...ANSWERS,
  // A column with more Orders than it shows links to the rest of them.
  [
    "/api/dashboard",
    {
      ...ANSWERS.get("/api/dashboard"),
      orders: [owned],
      columnTotals: { ...countByStatus([owned]), Owned: 9 },
    },
  ],
  ["/api/orders/od-1", { ...order, orderId: "od-1", itemCount: 1 }],
  ["/api/orders/od-1/items/ids", { ids: [item.id], head: [item], totalCount: 1 }],
  ["/api/item/101/orders", { orders: [] }],
  ["/api/lists/l1", { id: "l1", title: "Grails", description: "" }],
  [
    "/api/lists/l1/members",
    {
      items: [{ ...figure, id: "m-1", type: "item", targetId: "item-1", itemExternalId: 101 }],
      totalCount: 1,
    },
  ],
  [
    "/api/wishlist",
    {
      items: [
        {
          ...figure,
          id: "w-1",
          itemId: "item-1",
          itemExternalId: 101,
          category: null,
          position: 0,
          createdAt: "2026-01-01T00:00:00.000Z",
          latestRelease: null,
        },
      ],
      totalCount: 1,
    },
  ],
  [
    "/api/trash",
    {
      items: [
        { id: "t-1", kind: "list", title: "Old", itemCount: 1, deletedAt: "2026-12-20T00:00:00Z" },
      ],
      totalCount: 1,
    },
  ],
]);

const NEW_YEAR = "2027-01-01T01:00:00Z";
let kaomoji = spyOn(Math, "random");
beforeAll(() => {
  Object.defineProperty(document, "fonts", { value: { ready: Promise.resolve() } });
  kaomoji = spyOn(Math, "random").mockReturnValue(0);
});
/** What the page on screen asked the server for. */
const asked = new Set<string>();
const queryClients = new Set<QueryClient>();
function leavePage() {
  cleanup();
  for (const queryClient of queryClients) queryClient.clear();
  queryClients.clear();
}
afterEach(() => {
  leavePage();
  setSystemTime();
});
afterAll(() => {
  kaomoji.mockRestore();
  if (realTimeZone === undefined) delete process.env.TZ;
  else process.env.TZ = realTimeZone;
});

/** Turns an answer into what the server would send if nothing had been added yet. */
const emptied = (key: string, value: JsonValue): JsonValue => {
  if (Array.isArray(value)) return [];
  return /count$|^total/iu.test(key) ? 0 : value;
};

async function look<Seen>(
  { file, url }: (typeof pages)[number],
  { now = NEW_YEAR, isEmpty = false },
  see: () => Seen,
): Promise<Seen> {
  setSystemTime(new Date(now));
  asked.clear();
  const unanswered = new Set<string>();
  stubFetch((request) => {
    const { pathname, search } = new URL(request.url);
    asked.add(`${pathname}${search}`);
    const answer = answers.get(pathname);
    if (!answer) unanswered.add(pathname);
    return new Response(JSON.stringify(answer ?? null, isEmpty ? emptied : undefined), {
      headers: { "content-type": "application/json" },
    });
  });
  const { Route }: { Route: AnyRoute } = await import(path.join(PAGES, file));
  const { component, validateSearch } = Route.options;
  if (!component) throw new Error(`${file} has no component`);
  leavePage();
  const queryClient = createQueryClient();
  queryClients.add(queryClient);
  await renderAppRoute(url, [{ path: pathOf(file), component, validateSearch }], queryClient);
  // A read can start another, such as a list's ids and then its rows.
  for (let quiet = 0; quiet < 2; quiet++) {
    await act(() => Bun.sleep(10));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  }
  const seen = see();
  if (unanswered.size > 0)
    throw new Error(`Add what the server sends for ${[...unanswered].join(", ")} to the answers.`);
  return seen;
}

/** Every text and link on the page, in order. */
function textAndLinks(): string[] {
  return [...document.body.querySelectorAll("*")].flatMap((element) => {
    if (element.matches("style, script")) return [];
    const texts = [...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE);
    return [element.getAttribute("href"), ...texts.map((text) => text.textContent)].flatMap(
      (said) => (said?.trim() ? [said.trim()] : []),
    );
  });
}

describe("the same answers read the same, whatever month it is where the browser is", () => {
  /** A text that names a day, a month or a year. */
  const PERIOD = /\b(?:Dec(?:ember)?|Jan(?:uary)?|202[67])\b|^\d+$/u;
  // What follows the collector's own calendar without asking the server for that period.
  const OWN_CLOCK = new Map([
    // Example dates in the chosen format.
    ["/settings", /^\d\d\/\d\d\/202[67]$/u],
    // Counted down from the time it was deleted.
    ["/trash", /\d+ days left$/u],
  ]);

  test.each(pages)("$url", async (page) => {
    const see = () => ({ said: textAndLinks(), asked: [...asked].toSorted() });
    const here = await look(page, { now: NEW_YEAR }, see);
    const yearBefore = await look(page, { now: "2026-12-31T20:00:00Z" }, see);
    // A page that asks for its own month or dates gets that period's data, so it may name the period.
    const choosesPeriod = !Bun.deepEquals(here.asked, yearBefore.asked);
    const isServers = (said: string) =>
      !(choosesPeriod && PERIOD.test(said)) && !OWN_CLOCK.get(page.url)?.test(said);
    const only = (some: string[], others: string[]) =>
      some.filter((said) => isServers(said) && !others.includes(said));
    const differs = [...only(here.said, yearBefore.said), ...only(yearBefore.said, here.said)];
    if (differs.length > 0)
      throw new Error(
        `The server sent the same answer both times, but the page worked out part of it from the browser's own clock: ${differs.map((said) => `"${said}"`).join(", ")}. The server cut its data at its own date, so near midnight the two disagree. Send that date in the answer and show it. If the page follows the collector's own calendar on purpose, add its text to OWN_CLOCK in this test.`,
      );
  });
});

describe("a page shows no error screen, whatever its search holds", () => {
  test.each(files.map((file) => ({ file, url: urlOf(file) })))("$url", async (page) => {
    const { Route }: { Route: AnyRoute } = await import(path.join(PAGES, page.file));
    const names = searchNames(Route.options.validateSearch);
    const broken: string[] = [];
    for (const value of names.length > 0 ? SEARCH_VALUES : []) {
      const search = new URLSearchParams(names.map((name) => [name, value]));
      const at = { file: page.file, url: `${page.url}?${search}` };
      const said = await look(at, {}, () => document.body.textContent);
      if (said.includes("Something went wrong!")) broken.push(`${at.url}: ${said.slice(0, 200)}`);
    }
    if (broken.length > 0)
      throw new Error(
        `The page crashes on what its address holds. Read the search with readSearch, and give each value it lets through an answer:\n${broken.join("\n")}`,
      );
  });
});

describe("a page with nothing on it yet offers the same ways to add as a full one", () => {
  const isShown = (element: Element) => !element.closest("[hidden], .hidden, .invisible");

  function waysToAdd() {
    const links = [...document.querySelectorAll<HTMLAnchorElement>('a[href^="/add"]')].filter(
      isShown,
    );
    const buttons = [...document.querySelectorAll("button")].filter(isShown);
    return [
      ...links.map((link) => {
        const search = new URL(link.href, "http://myakiba.test").searchParams;
        search.delete("returnTo");
        return [...search].map(([name, value]) => `${name}=${value}`);
      }),
      ...buttons
        .map((button) => button.textContent.trim())
        .flatMap((text) => (/^(?:New|Create) \w/u.test(text) ? [[text]] : [])),
    ];
  }

  test.each(pages)("$url", async (page) => {
    const whenFull = await look(page, {}, waysToAdd);
    const whenEmpty = await look(page, { isEmpty: true }, waysToAdd);
    const lost = whenFull.filter(
      (way) => !whenEmpty.some((other) => way.every((part) => other.includes(part))),
    );
    if (lost.length > 0)
      throw new Error(
        `With nothing on the page, its control that adds (${lost.map((way) => way.join(" ")).join(", ")}) is gone, and that is when it is needed most. Keep the control outside the part that is swapped for the empty message.`,
      );
  });
});
