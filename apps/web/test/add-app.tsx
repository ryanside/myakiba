// The Add page in a real router, with a fake server and extension, for the tests that drive it.
import { mock } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { AnyRouter, RouterHistory } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { ItemRelease } from "@myakiba/contracts/item/schema";
import { parseJson } from "@myakiba/utils/parse-json";
import * as z from "zod";
import type { DraftRow } from "@/components/add/add-draft";
import type { AddItem } from "@/components/add/commit-input";
import { Toaster } from "@/components/ui/toast";
import { delegatingBridge, fakeExtension } from "./fake-extension";

type Answer =
  | { readonly data: unknown; readonly error: null }
  | { readonly data: null; readonly error: { readonly status: number; readonly value: unknown } };

const ok = <Data,>(data: Data): Answer => ({ data, error: null });
export const refused = (status: number, value: string): Answer => ({
  data: null,
  error: { status, value },
});

type CommitBody = {
  readonly commitId: string;
  readonly rows: readonly {
    readonly itemId: string;
    readonly price: number | null;
    readonly releaseId?: string;
    readonly shippingMethod?: string;
    readonly shop?: string;
    readonly score?: string;
    readonly count?: number;
    readonly condition?: string;
    readonly notes?: string;
    readonly tags?: readonly string[];
    readonly orderDate?: string | null;
    readonly paymentDate?: string | null;
    readonly shippingDate?: string | null;
    readonly collectionDate?: string | null;
  }[];
  readonly ownership: {
    readonly kind: string;
    readonly shared?: Readonly<Record<string, string | number | null>>;
    readonly order?: {
      readonly fields?: Readonly<
        Record<
          string,
          string | number | boolean | null | { readonly start: string; readonly precision: string }
        >
      >;
    };
  };
  readonly wishlist: boolean;
  readonly listIds: readonly string[];
};

const searchAnswer = (text: string): Answer => {
  const items = [...server.items.values()].filter(({ title }) =>
    title.toLowerCase().includes(text.toLowerCase()),
  );
  return ok({ items, totalCount: items.length });
};

const wishlistAnswer = (): Answer => {
  const items = [...server.items.values()]
    .filter(({ wishlisted }) => wishlisted)
    .map(({ itemId, externalId, title, image, category }, position) => ({
      id: `wishlist-${itemId}`,
      itemId,
      itemExternalId: externalId,
      title,
      image,
      category,
      position,
      createdAt: "2026-01-01T00:00:00.000Z",
      latestRelease: null,
    }));
  return ok({ items, totalCount: items.length });
};

const answerOf = (body: CommitBody) =>
  ok({
    committed: body.rows.map(({ itemId }) => {
      const item = server.items.get(itemId);
      return {
        itemId,
        externalId: item?.externalId ?? null,
        title: item?.title ?? itemId,
        image: item?.image ?? null,
        collectionId: body.ownership.kind === "none" ? null : `collection-${itemId}`,
      };
    }),
    orderId: body.ownership.kind === "order" ? "order-answered" : null,
    wishlistAdded: body.wishlist ? body.rows.length : 0,
    listIds: body.listIds,
  });

const freshServer = () => ({
  releases: new Map<string, readonly ItemRelease[]>(),
  releasesGate: null as Promise<void> | null,
  releasesFailure: null as Answer | null,
  /** What a stub page shows under its heading, by its path. */
  pages: new Map<string, () => ReactNode>(),
  items: new Map<string, AddItem>(),
  itemsFailure: null as Answer | null,
  /** Holds every read of the rows' Items until it resolves. */
  itemsGate: null as Promise<void> | null,
  searches: [] as string[],
  search: async (text: string): Promise<Answer> => searchAnswer(text),
  commits: [] as CommitBody[],
  commitAnswer: async (body: CommitBody): Promise<Answer> => answerOf(body),
  uploads: [] as number[],
  uploadAnswer: async (mfcItemId: number): Promise<Answer> =>
    ok({ saved: "created", itemId: `item-${mfcItemId}`, mfcItemId }),
  orders: new Map<string, string>(),
  orderImages: new Map<string, readonly string[]>(),
  orderTotals: new Map<string, number>(),
  /** Holds every read of one Order until it resolves. */
  orderGate: null as Promise<void> | null,
  orderFailure: null as Answer | null,
  ordersFailure: null as Answer | null,
  listsFailure: null as Answer | null,
  lists: [] as { readonly id: string; readonly title: string }[],
  createdLists: [] as string[],
  unwished: [] as string[],
  unwishAnswer: (_itemId: string): Answer => ok({ removedCount: 1 }),
});

export const server = freshServer();

export function resetServer() {
  Object.assign(server, freshServer());
}

await mock.module("@/lib/treaty-client", () => ({
  app: {
    api: {
      wishlist: Object.assign(
        ({ itemId }: { readonly itemId: string }) => ({
          delete: async () => {
            server.unwished.push(itemId);
            const answer = server.unwishAnswer(itemId);
            const removed = server.items.get(itemId);
            if (answer.error === null && removed) {
              server.items.set(itemId, { ...removed, wishlisted: false });
            }
            return answer;
          },
        }),
        { get: async () => wishlistAnswer() },
      ),
      vocabulary: {
        get: async () =>
          ok({
            shops: [],
            unassignedShop: { ownedUses: 0, orderUses: 0 },
            tags: [],
            scales: [],
          }),
      },
      add: {
        items: {
          get: async ({ query }: { readonly query: { readonly ids: readonly string[] } }) => {
            await server.itemsGate;
            return (
              server.itemsFailure ??
              ok({
                items: query.ids.flatMap((id) => {
                  const item = server.items.get(id);
                  return item ? [item] : [];
                }),
              })
            );
          },
        },
        commit: {
          post: async (body: CommitBody) => {
            server.commits.push(body);
            return server.commitAnswer(body);
          },
        },
      },
      search: {
        items: {
          get: async ({ query }: { readonly query: { readonly query: string } }) => {
            server.searches.push(query.query);
            return server.search(query.query);
          },
        },
        orders: {
          get: async ({ query }: { readonly query: { readonly offset: number } }) =>
            server.ordersFailure ??
            ok({
              orderIdsAndTitles: [...server.orders]
                .slice(query.offset, query.offset + 20)
                .map(([id, title]) => ({
                  id,
                  title,
                  images: server.orderImages.get(id) ?? [],
                })),
            }),
        },
      },
      orders: ({ orderId }: { readonly orderId: string }) => ({
        get: async () => {
          await server.orderGate;
          if (server.orderFailure) return server.orderFailure;
          const title = server.orders.get(orderId);
          return title === undefined
            ? refused(404, "Order not found")
            : ok({
                orderId,
                title,
                status: "Ordered",
                total: server.orderTotals.get(orderId) ?? 0,
                images: server.orderImages.get(orderId) ?? [],
              });
        },
      }),
      item: ({ id }: { readonly id: string | number }) => ({
        get: async () => {
          const item = [...server.items.values()].find(({ externalId }) => externalId === id);
          return item
            ? ok({ ...item, isWishlisted: item.wishlisted })
            : refused(404, "Item not found");
        },
        releases: {
          get: async () => {
            await server.releasesGate;
            if (server.releasesFailure) return server.releasesFailure;
            return ok({ releases: server.releases.get(String(id)) ?? [] });
          },
        },
      }),
      lists: Object.assign(
        ({ listId }: { readonly listId: string }) => ({
          get: async () => {
            const list = server.lists.find(({ id }) => id === listId);
            return list === undefined ? refused(404, "List not found") : ok(list);
          },
        }),
        {
          get: async () =>
            server.listsFailure ?? ok({ items: server.lists, totalCount: server.lists.length }),
          post: async ({ title }: { readonly title: string }) => {
            server.createdLists.push(title);
            const list = { id: `created-${server.createdLists.length}`, title };
            server.lists.push(list);
            return ok(list);
          },
        },
      ),
      "mfc-items": {
        post: async ({ mfcItemId }: { readonly mfcItemId: number }) => {
          server.uploads.push(mfcItemId);
          return server.uploadAnswer(mfcItemId);
        },
      },
    },
  },
}));

let extension = fakeExtension();
const { createExtensionBridge } = await import("@/lib/extension-bridge");
let bridge = createExtensionBridge(extension.window, { picksAnswerMs: 50 });
await mock.module("@/lib/extension-bridge", () => ({
  createExtensionBridge,
  extensionBridge: delegatingBridge(() => bridge),
}));

const { AddPage } = await import("@/components/add/add-page");
const { addSearchSchema } = await import("@/lib/add-search");

export function loadExtension(
  options: Parameters<typeof fakeExtension>[0],
  { picksAnswerMs = 50 }: { readonly picksAnswerMs?: number } = {},
) {
  extension = fakeExtension(options);
  bridge = createExtensionBridge(extension.window, { picksAnswerMs });
  return extension;
}

export const item = (itemId: string, overrides: Partial<AddItem> = {}): AddItem => ({
  itemId,
  externalId: 1000,
  title: `Figure ${itemId}`,
  image: null,
  category: "Prepainted",
  latestRelease: {
    id: `release-${itemId}`,
    date: { start: "2027-01-15", precision: "day" },
    type: "Standard",
    barcode: null,
    price: 500_000,
    priceCurrency: "USD",
  },
  collectionCount: 0,
  onOrderCount: 0,
  wishlisted: false,
  ...overrides,
});

export function seedItems(...items: readonly AddItem[]) {
  for (const seeded of items) server.items.set(seeded.itemId, seeded);
}

export const USER = {
  id: "collector",
  email: "collector@example.com",
  emailVerified: true,
  username: "collector",
  currency: "USD",
  dateFormat: "MM/DD/YYYY",
  hasSeenOnboarding: true,
};

export const ITEM_ID = "miku00000001";
export const OTHER_ID = "rem000000002";

/** An empty tab and server, the extension installed, and two Items in the Item Database. */
export function startWithTwoItems() {
  sessionStorage.clear();
  localStorage.clear();
  resetServer();
  loadExtension({});
  seedItems(
    item(ITEM_ID, { title: "Hatsune Miku", externalId: 98_777 }),
    item(OTHER_ID, { title: "Rem", externalId: 112_233 }),
  );
}

/** Where the Add draft lives in sessionStorage. */
export const DRAFT_KEY = "myakiba:account:add-draft";

/** Leaves `rows` in the tab as the Add draft of `USER`, as a reload finds them. */
export function seedDraft(rows: readonly DraftRow[]) {
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ userId: USER.id, value: rows }));
}

/** Leaves the Items in the tab as selected rows with nothing typed. */
export const draft = (...itemIds: readonly string[]) =>
  seedDraft(itemIds.map((itemId) => ({ itemId, overrides: {}, selected: true })));

export const rowsLoaded = () => screen.findAllByRole("checkbox", { name: /^Select (?!all)/u });

/** The Items of the Add draft the tab holds, or null when it holds none. */
export function draftItemIds(): readonly string[] | null {
  const stored = sessionStorage.getItem(DRAFT_KEY);
  if (stored === null) return null;
  const saved = z.object({ value: z.array(z.object({ itemId: z.string() })) });
  return parseJson(saved, stored)
    .unwrap()
    .value.map(({ itemId }) => itemId);
}

/** Holds the commit's answer until the returned function runs. */
export function holdAnswer(settle = server.commitAnswer) {
  const held = Promise.withResolvers<null>();
  server.commitAnswer = async (body) => {
    await held.promise;
    return settle(body);
  };
  return () => held.resolve(null);
}

/** The account the open page's route reads, which `signInElsewhere` changes without a reload. */
let signedIn = USER;

/** Signs `user` in under the open page without a reload, as a sign-in from another tab does. */
export async function signInElsewhere(router: AnyRouter, user: Partial<typeof USER>) {
  signedIn = { ...USER, ...user };
  await router.invalidate();
}

function appRouter(history: RouterHistory, user: typeof USER, content: () => ReactNode) {
  signedIn = user;
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    beforeLoad: () => ({ session: { user: signedIn } }),
    component: Outlet,
  });
  const stub = (path: string) =>
    createRoute({
      getParentRoute: () => app,
      path,
      component: () => (
        <>
          <h1>{path}</h1>
          {server.pages.get(path)?.()}
        </>
      ),
    });
  const add = createRoute({
    getParentRoute: () => app,
    path: "/add",
    validateSearch: addSearchSchema,
    component: AddRoute,
  });
  function AddRoute() {
    const search = add.useSearch();
    return content() ?? <AddPage search={search} />;
  }
  return createRouter({
    routeTree: root.addChildren([
      app.addChildren([
        add,
        stub("/collection"),
        stub("/wishlist"),
        stub("/items"),
        stub("/lists"),
        stub("/lists/$listId"),
        stub("/orders"),
        stub("/orders/$id"),
        stub("/item/$externalId"),
        stub("/item/custom/$id"),
      ]),
    ]),
    history,
  });
}

export function reloadAddPage(router: AnyRouter) {
  cleanup();
  return mount(appRouter(router.history, signedIn, () => null));
}

function mount(router: ReturnType<typeof appRouter>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <Toaster>
        <RouterProvider router={router} />
      </Toaster>
    </QueryClientProvider>,
  );
  return router;
}

/** Opens the Add page at `entry`, such as `/add?to=collection`. */
export function openAddPage(entry = "/add", user: Partial<typeof USER> = {}) {
  return mount(
    appRouter(createMemoryHistory({ initialEntries: [entry] }), { ...USER, ...user }, () => null),
  );
}

/** Renders `ui` inside the app's route, for a component that needs a router and a session. */
export function renderInApp(ui: ReactNode, user: Partial<typeof USER> = {}) {
  return mount(
    appRouter(createMemoryHistory({ initialEntries: ["/add"] }), { ...USER, ...user }, () => ui),
  );
}
