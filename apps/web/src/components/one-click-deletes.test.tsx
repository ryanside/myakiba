import { afterEach, expect, mock, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { OrderItem } from "@myakiba/contracts/orders/types";
import { stubFetch } from "../../test/app-route";
import { collectionItem } from "../../test/collection-item";
import { movedToTrash } from "../../test/deleted";
import { order } from "../../test/order";
import { answerOrderItems, readsOrderItems } from "../../test/orders-list";
import { stillRouter } from "../../test/still-router";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(30_000);

Object.defineProperty(document, "fonts", {
  configurable: true,
  value: { ready: Promise.resolve() },
});

let leaving = Promise.withResolvers<undefined>();
const router = { ...stillRouter, latestLocation: { href: "/", pathname: "/", state: {} } };
const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  useParams: () => ({ externalId: 1, id: "od-alpha" }),
  useNavigate: () => () => leaving.promise,
  useRouter: () => router,
  useElementScrollRestoration: () => {},
  useLocation: () => "/",
  getRouteApi: () => ({
    useRouteContext: () => ({ session: { user: { currency: "USD", dateFormat: "MM/DD/YYYY" } } }),
  }),
  Link: ({ children }: { readonly children: ReactNode }) => <a href="#link">{children}</a>,
}));

const { Route: itemRoute } = await import("@/routes/(app)/item_.$externalId");
const { Route: listRoute } = await import("@/routes/(app)/lists_.$listId");
const { Route: listsRoute } = await import("@/routes/(app)/lists");
const { Route: orderRoute } = await import("@/routes/(app)/orders_.$id");
const ItemPage = itemRoute.options.component as () => ReactNode;
const ListPage = listRoute.options.component as () => ReactNode;
const ListsPage = listsRoute.options.component as () => ReactNode;
const OrderPage = orderRoute.options.component as () => ReactNode;
Object.assign(listRoute, { useParams: () => ({ listId: "list-1" }) });

let queryClient = new QueryClient();

afterEach(() => {
  cleanup();
  queryClient.clear();
  leaving = Promise.withResolvers();
});

function serve(read: (path: string, url: URL) => object) {
  const answer = Promise.withResolvers<undefined>();
  const deletes: string[] = [];
  stubFetch(async (request) => {
    const url = new URL(request.url);
    const { pathname } = url;
    if (pathname === "/api/lists/targets/options") return Response.json({ lists: [] });
    if (request.method !== "DELETE") {
      const answered = read(pathname, url);
      return answered instanceof Response ? answered : Response.json(answered);
    }
    deletes.push(`${pathname} ${await request.text()}`);
    await answer.promise;
    return Response.json(movedToTrash());
  });
  return { deletes, answer: () => act(async () => answer.resolve()) };
}

function renderPage(Page: () => ReactNode) {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <Page />
    </QueryClientProvider>,
  );
  return userEvent.setup({ delay: null });
}

const disabled = (button: HTMLElement) =>
  button.hasAttribute("disabled") || button.getAttribute("aria-disabled") === "true";

test("a second press of the Item page's delete never reaches the Collection Item that moved up", async () => {
  const item = {
    id: "item-1",
    title: "Miku",
    entries: [],
    version: [],
    releases: [],
    updatedAt: "2026-10-01T00:00:00.000Z",
  };
  const collection = [
    collectionItem({ id: "co-first", notes: "First copy" }),
    collectionItem({ id: "co-second", notes: "Second copy" }),
  ];
  const server = serve((path) => {
    if (path === "/api/item/1") return { item, isWishlisted: false };
    return path.endsWith("/orders") ? { orders: [] } : { collection };
  });
  const user = renderPage(ItemPage);
  const buttons = () => screen.getAllByRole("button", { name: "Delete collection item" });
  await screen.findByText("First copy");

  const [first] = buttons();
  if (!first) throw new Error("the first Collection Item has no delete button");
  await user.click(first);
  await waitFor(() => expect(server.deletes).toEqual(['/api/collection {"ids":["co-first"]}']));
  await waitFor(() => expect(screen.queryAllByText("First copy").length).toBe(0));

  const [movedUp] = buttons();
  if (!movedUp) throw new Error("the second Collection Item has no delete button");
  await user.click(movedUp);
  await act(() => Bun.sleep(50));
  expect(server.deletes).toHaveLength(1);

  await server.answer();
  await waitFor(() => expect(buttons().some(disabled)).toBe(false));
});

test("a List's menu cannot delete it twice", async () => {
  const list = { id: "list-1", title: "Figures", description: "", images: [], position: 0 };
  const server = serve(() => ({ items: [list], totalCount: 1 }));
  const user = renderPage(ListsPage);
  const chooseDelete = async () => {
    await user.click(await screen.findByRole("button", { name: "Actions for Figures" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
  };

  await chooseDelete();
  await waitFor(() => expect(server.deletes).toHaveLength(1));
  await chooseDelete();
  await act(() => Bun.sleep(50));
  expect(server.deletes).toHaveLength(1);
});

test("the List page's delete stays off until the page has been left", async () => {
  const server = serve((path) =>
    path === "/api/lists/list-1"
      ? { id: "list-1", title: "Figures", description: "" }
      : { items: [], totalCount: 0 },
  );
  const user = renderPage(ListPage);
  await screen.findByRole("heading", { name: "Figures" });

  await user.click(screen.getByRole("button", { name: "Delete List" }));
  await waitFor(() => expect(server.deletes).toHaveLength(1));
  await server.answer();
  await act(() => Bun.sleep(50));
  await user.click(screen.getByRole("button", { name: "Delete List" }));
  await act(() => Bun.sleep(50));
  expect(server.deletes).toHaveLength(1);
});

test("an Order Item the action bar is removing cannot be removed from its row too", async () => {
  const {
    itemScale: _scale,
    createdAt: _created,
    updatedAt: _updated,
    ...item
  } = collectionItem({ id: "co-miku", orderId: "od-alpha", itemTitle: "Miku" });
  const items: OrderItem[] = [item];
  const server = serve((_path, url) =>
    readsOrderItems(url)
      ? answerOrderItems(url, items)
      : { ...order, orderId: "od-alpha", title: "Alpha" },
  );
  const user = renderPage(OrderPage);
  const title = await screen.findByText("Miku");
  const row = title.closest("tr");
  if (!row) throw new Error("the Order Item has no row");

  await user.click(within(row).getByRole("checkbox", { name: "Select row" }));
  await user.click(within(screen.getByRole("toolbar")).getByText("Remove Items"));
  await waitFor(() => expect(server.deletes).toHaveLength(1));
  expect(disabled(within(row).getByRole("button", { name: "Open menu" }))).toBe(true);
});
