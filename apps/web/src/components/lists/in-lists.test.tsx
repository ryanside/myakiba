import { afterEach, expect, mock, test } from "bun:test";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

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
  useRouter: () => ({ history: { canGoBack: () => false, back: () => {} } }),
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

const realFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

/** Answers the page's reads, and the Lists read with these Lists. Returns the targets each Lists read asked about. */
function answerPage(lists: readonly ListOption[]): unknown[] {
  const asked: unknown[] = [];
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      if (pathname === "/api/lists/targets/options") {
        const body: unknown = await request.json();
        asked.push(body);
        return Response.json({ lists });
      }
      if (pathname === "/api/item/98777") return Response.json(ITEM);
      if (pathname === "/api/item/98777/orders") return Response.json({ orders: [] });
      if (pathname === "/api/item/98777/collection") {
        return Response.json({ collection: [collectionItem("ci-1"), collectionItem("ci-2")] });
      }
      if (pathname === "/api/orders/od-alpha") return Response.json(ORDER);
      if (pathname.startsWith("/api/orders/od-alpha/items")) {
        return Response.json({ items: [], totalCount: 0, limit: 12, offset: 0 });
      }
      return new Response("Not found", { status: 404 });
    },
    { preconnect: realFetch.preconnect },
  );
  return asked;
}

async function open(Page: () => ReactNode, heading: string, targets: readonly unknown[]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <Page />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: heading });
  await waitFor(
    () => {
      const read = queryClient.getQueryState(["lists", "target-options", targets]);
      expect(read?.status).toBe("success");
    },
    { onTimeout: (error) => error },
  );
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
    heading: "Alpha Order",
    targets: [{ type: "order", id: "od-alpha" }],
  },
] as const;

for (const { page, Page, heading, targets } of pages) {
  const openPage = () => open(Page, heading, targets);

  test(`an ${page} page held by no List shows no List line`, async () => {
    const asked = answerPage([
      { id: "list-grails", title: "Grails", memberCount: 0 },
      { id: "list-gifts", title: "Gifts", memberCount: 0 },
    ]);
    await openPage();

    expect(asked).toEqual([{ targets }]);
    expect(shownLabel()).toBe(false);
    expect(listLinks()).toEqual([]);
  });

  test(`an ${page} page held by one List links that List`, async () => {
    answerPage([
      { id: "list-grails", title: "Grails", memberCount: 1 },
      { id: "list-gifts", title: "Gifts", memberCount: 0 },
    ]);
    await openPage();

    expect(shownLabel()).toBe(true);
    expect(listLinks()).toEqual([["Grails", "/lists/list-grails"]]);
  });

  test(`an ${page} page held by several Lists links each once, in List order`, async () => {
    answerPage([
      { id: "list-grails", title: "Grails", memberCount: 1 },
      { id: "list-gifts", title: "Gifts", memberCount: 0 },
      { id: "list-shelf", title: "Display shelf", memberCount: 2 },
      { id: "list-2027", title: "Preorders 2027", memberCount: 1 },
    ]);
    await openPage();

    expect(shownLabel()).toBe(true);
    expect(listLinks()).toEqual([
      ["Grails", "/lists/list-grails"],
      ["Display shelf", "/lists/list-shelf"],
      ["Preorders 2027", "/lists/list-2027"],
    ]);
  });
}
