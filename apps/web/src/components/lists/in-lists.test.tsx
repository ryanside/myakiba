import { afterEach, expect, mock, test } from "bun:test";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { ListTarget } from "@myakiba/contracts/lists/schema";
import { answerOrderItems } from "../../../test/orders-list";
import { stillRouter } from "../../../test/still-router";

function hrefOf(
  to: string | undefined,
  params: Record<string, string | number> | undefined,
): string {
  return Object.entries(params ?? {}).reduce(
    (path, [name, value]) => path.replace(`$${name}`, String(value)),
    to ?? "#",
  );
}

const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  useParams: () => ({ externalId: 98_777, id: "od-alpha" }),
  useNavigate: () => async () => {},
  useRouter: () => stillRouter,
  useLocation: () => "/",
  getRouteApi: () => ({
    useRouteContext: () => ({ session: { user: { currency: "USD", dateFormat: "MM/DD/YYYY" } } }),
  }),
  Link: ({
    to,
    params,
    className,
    children,
  }: {
    readonly to?: string;
    readonly params?: Record<string, string | number>;
    readonly className?: string;
    readonly children?: ReactNode;
  }) => (
    <a href={hrefOf(to, params)} className={className}>
      {children}
    </a>
  ),
}));

const { InLists } = await import("@/components/lists/in-lists");
const { lists: listReads } = await import("@/data/resources/lists");
const { Route: ItemRoute } = await import("@/routes/(app)/item_.$externalId");
const { Route: OrderRoute } = await import("@/routes/(app)/orders_.$id");
const ItemPage = ItemRoute.options.component as () => ReactNode;
const OrderPage = OrderRoute.options.component as () => ReactNode;

const ITEM = {
  item: {
    id: "item-alpha",
    title: "Alpha Figure",
    mfcTitle: null,
    category: "Prepainted",
    entries: [],
    image: null,
    numbering: null,
    scale: null,
    version: [],
    releases: [],
    updatedAt: "2026-10-01T00:00:00.000Z",
  },
  isWishlisted: false,
};

const collectionItem = (id: string) => ({
  id,
  itemId: "item-alpha",
  orderId: null,
  status: "Owned",
  count: 1,
  releaseId: null,
  score: "0.0",
  price: 1000,
  shop: "",
  orderDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "n/a",
  tags: [],
  condition: "New",
  notes: "",
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
});

const ORDER = {
  orderId: "od-alpha",
  title: "Alpha Order",
  shop: "AmiAmi",
  orderDate: "2026-10-01",
  releaseDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "n/a",
  status: "Ordered",
  paid: true,
  total: 0,
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
  images: [],
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
  itemCount: 0,
};

type ListOption = { readonly id: string; readonly title: string; readonly memberCount: number };
type AskedTarget = { readonly type: string; readonly id: string };
type Hover = (args: never) => Promise<void>;
type ListsFor = (targets: readonly AskedTarget[]) => readonly ListOption[];

const realFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

function answerPage(lists: readonly ListOption[], listsFor: ListsFor = () => lists): unknown[] {
  const asked: unknown[] = [];
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      if (pathname === "/api/lists/targets/options") {
        const body: { readonly targets: readonly AskedTarget[] } = await request.json();
        asked.push(body);
        return Response.json({ lists: listsFor(body.targets) });
      }
      if (pathname === "/api/item/98777") return Response.json(ITEM);
      if (pathname === "/api/item/98777/orders") return Response.json({ orders: [] });
      if (pathname === "/api/item/98777/collection") {
        return Response.json({ collection: [collectionItem("ci-1"), collectionItem("ci-2")] });
      }
      if (pathname === "/api/orders/od-alpha") return Response.json(ORDER);
      if (pathname.startsWith("/api/orders/od-alpha/items")) {
        return answerOrderItems(new URL(request.url));
      }
      return new Response("Not found", { status: 404 });
    },
    { preconnect: realFetch.preconnect },
  );
  return asked;
}

const newQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

async function listsReadSettles(queryClient: QueryClient, targets: readonly ListTarget[]) {
  await waitFor(
    () => {
      const read = queryClient.getQueryState(listReads.holding.key(targets));
      expect(read?.status).toBe("success");
    },
    { onTimeout: (error) => error },
  );
}

async function open(
  Page: () => ReactNode,
  heading: string,
  targets: readonly ListTarget[],
  queryClient = newQueryClient(),
) {
  render(
    <QueryClientProvider client={queryClient}>
      <Page />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: heading });
  await listsReadSettles(queryClient, targets);
}

function listLinks() {
  return screen
    .queryAllByRole("link")
    .filter((link) => link.getAttribute("href")?.startsWith("/lists/"))
    .map((link) => [link.textContent, link.getAttribute("href")]);
}

const shownLabel = () => document.body.textContent?.includes("Lists:") ?? false;

const pages = [
  {
    page: "Item",
    Page: ItemPage,
    hover: (queryClient: QueryClient) =>
      (ItemRoute.options.loader as Hover)({
        context: { queryClient },
        cause: "preload",
        params: { externalId: 98_777 },
      } as never),
    hoverWaitsForLists: false,
    heading: "Alpha Figure",
    targets: [
      { type: "item", id: "item-alpha" },
      { type: "collectionItem", id: "ci-1" },
      { type: "collectionItem", id: "ci-2" },
    ],
  },
  {
    page: "Order",
    Page: OrderPage,
    hover: (queryClient: QueryClient) =>
      (OrderRoute.options.loader as Hover)({
        context: { queryClient },
        cause: "preload",
        params: { id: "od-alpha" },
      } as never),
    hoverWaitsForLists: true,
    heading: "Alpha Order",
    targets: [{ type: "order", id: "od-alpha" }],
  },
] as const;

const [itemPage] = pages;

test("an Item page held by no List shows no List line", async () => {
  const asked = answerPage([
    { id: "list-grails", title: "Grails", memberCount: 0 },
    { id: "list-gifts", title: "Gifts", memberCount: 0 },
  ]);
  await open(ItemPage, itemPage.heading, itemPage.targets);

  expect(asked).toEqual([{ targets: itemPage.targets }]);
  expect(shownLabel()).toBe(false);
  expect(listLinks()).toEqual([]);
});

test("an Item page held by one List links that List", async () => {
  answerPage([
    { id: "list-grails", title: "Grails", memberCount: 1 },
    { id: "list-gifts", title: "Gifts", memberCount: 0 },
  ]);
  await open(ItemPage, itemPage.heading, itemPage.targets);

  expect(shownLabel()).toBe(true);
  expect(listLinks()).toEqual([["Grails", "/lists/list-grails"]]);
});

test("an Item page held by several Lists links each once, in List order", async () => {
  answerPage([
    { id: "list-grails", title: "Grails", memberCount: 1 },
    { id: "list-gifts", title: "Gifts", memberCount: 0 },
    { id: "list-shelf", title: "Display shelf", memberCount: 2 },
    { id: "list-2027", title: "Preorders 2027", memberCount: 1 },
  ]);
  await open(ItemPage, itemPage.heading, itemPage.targets);

  expect(shownLabel()).toBe(true);
  expect(listLinks()).toEqual([
    ["Grails", "/lists/list-grails"],
    ["Display shelf", "/lists/list-shelf"],
    ["Preorders 2027", "/lists/list-2027"],
  ]);
});

for (const { page, Page, hover, hoverWaitsForLists, heading, targets } of pages) {
  test(`an ${page} page after a hover shows the Lists its loader read, without asking again`, async () => {
    const asked = answerPage([{ id: "list-grails", title: "Grails", memberCount: 1 }]);
    const queryClient = newQueryClient();

    await hover(queryClient);
    const listsRead = () => queryClient.getQueryState(listReads.holding.key(targets));
    if (hoverWaitsForLists) expect(listsRead()?.status).toBe("success");
    await listsReadSettles(queryClient, targets);
    await open(Page, heading, targets, queryClient);

    expect(asked).toEqual([{ targets }]);
    expect(listLinks()).toEqual([["Grails", "/lists/list-grails"]]);
  });
}

test("Lists for more targets than one read takes are asked in batches and named once", async () => {
  const targets = Array.from({ length: 501 }, (_, index) => ({
    type: "collectionItem" as const,
    id: `ci-${index + 1}`,
  }));
  const asked = answerPage([], (batch) => [
    { id: "list-grails", title: "Grails", memberCount: batch.length === 1 ? 1 : 0 },
    { id: "list-shelf", title: "Display shelf", memberCount: batch.length === 1 ? 0 : 3 },
    { id: "list-gifts", title: "Gifts", memberCount: 0 },
  ]);
  const queryClient = newQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <InLists targets={targets} />
    </QueryClientProvider>,
  );

  await listsReadSettles(queryClient, targets.slice(0, 500));
  await listsReadSettles(queryClient, targets.slice(500));
  expect(asked).toHaveLength(2);
  expect(asked).toContainEqual({ targets: targets.slice(0, 500) });
  expect(asked).toContainEqual({ targets: targets.slice(500) });
  expect(await screen.findAllByRole("link")).toHaveLength(2);
  expect(listLinks()).toEqual([
    ["Grails", "/lists/list-grails"],
    ["Display shelf", "/lists/list-shelf"],
  ]);
});
