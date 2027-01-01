import { afterEach, describe, expect, test } from "bun:test";
import { Result } from "better-result";
import { readFileSync } from "node:fs";
import { cleanup, render, screen as page } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ExpenseOrder, ExpenseShopRow } from "@myakiba/contracts/expenses/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import { itemDatabaseSearchSchema } from "@myakiba/contracts/search/schema";
import type { ComponentProps, ReactNode } from "react";
import { ExpandedRowContent } from "./analytics/section-expanded-row";
import { SectionRelationships } from "./analytics/section-relationships";
import { CalendarItemRow } from "./calendar/calendar-item-row";
import { CalendarOrderRow } from "./calendar/calendar-order-row";
import { CollectionCardGrid } from "./collection/collection-card-grid";
import { CollectionGalleryGrid } from "./collection/collection-gallery-grid";
import { CollectionPendingContext } from "./collection/collection-pending-context";
import OrderKanban from "./dashboard/order-kanban";
import { uncutColumns } from "../../test/kanban-columns";
import { ReleaseCalendar } from "./dashboard/release-calendar";
import { DataTable } from "./data-table/data-table";
import { ExpenseOrderRow } from "./expenses/order-row";
import { ShopTableRowExpansion } from "./expenses/shop-table-row-expansion";
import { ItemDatabase } from "./item-database/item-database";
import { ListMemberGrid } from "./lists/list-member-grid";
import { Appearance } from "./settings/appearance";
import { OrdersCardGrid } from "./orders/orders-card-grid";
import { OrdersGalleryGrid } from "./orders/orders-gallery-grid";
import { OrderPendingContext } from "./orders/order-pending-context";
import { DataGrid } from "./reui/data-grid/data-grid";
import { DataGridTable } from "./reui/data-grid/data-grid-table";
import { WishlistItemGrid } from "./wishlist/wishlist-item-grid";
import { analytics } from "@/data/resources/analytics";
import { calendar } from "@/data/resources/calendar";
import { expenses } from "@/data/resources/expenses";
import { collection } from "@/data/resources/collection";
import { orders as orderReads } from "@/data/resources/orders";
import { RowHeights } from "@/hooks/use-window-rows";
import { searches } from "@/data/resources/search";
import type { MediaViewMode } from "@/components/ui/view-toggle";
import type { AnalyticsSectionRow } from "@/queries/analytics";
import type { CalendarItem, CalendarOrder } from "@/queries/calendar";
import type { DashboardKanbanOrder, ReleaseItem } from "@/queries/dashboard";
import { Route as ListsRoute } from "@/routes/(app)/lists";
import { collectionItem } from "../../test/collection-item";
import { IDLE_LIST_GRID, IDLE_WISHLIST_GRID } from "../../test/idle-grids";

afterEach(() => {
  localStorage.clear();
});

const image = "https://example.com/miku.jpg";

const wishlistItem = {
  id: "wishlist-1",
  itemId: "item-1",
  itemExternalId: 123,
  title: "Hatsune Miku",
  image,
  category: "Prepainted",
  latestRelease: {
    date: { start: "2026-01-02", precision: "day" },
    price: 12_000,
    priceCurrency: "JPY",
  },
} satisfies ComponentProps<typeof WishlistItemGrid>["items"][number];

const bare = { id: "item-2", externalId: null, title: "Kagamine Rin", image: null } as const;
const wishlistItems = [
  wishlistItem,
  {
    ...wishlistItem,
    id: "wishlist-2",
    itemId: bare.id,
    itemExternalId: null,
    title: bare.title,
    image: null,
    latestRelease: null,
  },
];

const members = [
  {
    id: "member-item",
    type: "item",
    targetId: "item-1",
    title: "Hatsune Miku",
    image,
    itemExternalId: 123,
  },
  {
    id: "member-order",
    type: "order",
    targetId: "order-1",
    title: "Miku order",
    images: [image, image],
  },
  {
    id: "member-bare",
    type: "item",
    targetId: bare.id,
    title: bare.title,
    image: null,
    itemExternalId: null,
  },
] satisfies ComponentProps<typeof ListMemberGrid>["members"];

const ownedItem = collectionItem({
  itemExternalId: 123,
  itemImage: image,
  itemCategory: "Prepainted",
  itemScale: "1/7",
  price: 12_000,
  shop: "AmiAmi",
});
const ownedItems = [
  ownedItem,
  {
    ...ownedItem,
    id: "collection-2",
    itemId: bare.id,
    itemExternalId: null,
    itemTitle: bare.title,
    itemImage: null,
  },
];

const order = {
  orderId: "order-1",
  title: "Miku order",
  shop: "AmiAmi",
  releaseDate: null,
  shippingMethod: "n/a",
  orderDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  status: "Ordered",
  paid: true,
  total: 12_000,
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
  itemCount: 2,
  images: [image, image],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
} satisfies Order;
const orders = [order, { ...order, orderId: "order-2", title: "Rin order", images: [] }];

const calendarItem = {
  releaseId: "release-1",
  releaseDate: { start: "2026-01-02", precision: "day" },
  itemId: "item-1",
  itemExternalId: 123,
  title: "Hatsune Miku",
  image,
  category: "Prepainted",
  price: 12_000,
  priceCurrency: "JPY",
} satisfies CalendarItem;

const calendarOrder = {
  orderId: "order-1",
  title: "Miku order",
  shop: "AmiAmi",
  images: [image],
  itemCount: 2,
  status: "Ordered",
  paid: true,
  releaseDate: { start: "2026-01-02", precision: "day" },
  total: 12_000,
} satisfies CalendarOrder;

const releaseItem = calendarItem satisfies ReleaseItem;

const expenseOrder = {
  orderId: "order-1",
  title: "Miku order",
  shop: "AmiAmi",
  expenseDate: { start: "2026-01-02", precision: "day" },
  images: [image],
  feeSpend: 1000,
  totalSpend: 12_000,
} satisfies ExpenseOrder;

const kanbanOrder = {
  orderId: "order-1",
  title: "Miku order",
  status: "Ordered",
  paid: true,
  shop: "AmiAmi",
  total: 12_000,
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  itemImages: [image],
  releaseDate: null,
  orderDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
} satisfies DashboardKanbanOrder;

const analyticsRow = {
  id: "shop-1",
  name: "AmiAmi",
  itemCount: 1,
  totalSpent: 12_000,
} satisfies AnalyticsSectionRow;
const analyticsItems = {
  sectionName: "shops",
  filters: { match: analyticsRow.id, limit: 6, offset: 0 },
} as const;
const analyticsRelationships = {
  sectionName: analyticsItems.sectionName,
  filters: { match: analyticsRow.id, relatedSection: "characters", limit: 5, offset: 0 },
} as const;

const expenseShop = {
  id: "shop-1",
  shop: "AmiAmi",
  spend: 12_000,
  share: 1,
  scope: "collection",
  itemCount: 1,
  averageItemCost: 12_000,
} satisfies ExpenseShopRow;

const noop = async () => Result.ok();
const ListsScreen = ListsRoute.options.component;

const tableRows = [{ id: "row-1", title: "Hatsune Miku" }];

function TableRow(): ReactNode {
  const table = useReactTable({
    data: tableRows,
    columns: [{ accessorKey: "title", header: "Title" }],
    getCoreRowModel: getCoreRowModel(),
  });
  return <DataTable table={table} empty={null} onRowClick={() => {}} />;
}

function GridRow(): ReactNode {
  const table = useReactTable({
    data: tableRows,
    columns: [{ accessorKey: "title", header: "Title" }],
    getCoreRowModel: getCoreRowModel(),
  });
  return (
    <DataGrid table={table} recordCount={tableRows.length}>
      <DataGridTable />
    </DataGrid>
  );
}

function wishlist(viewMode: MediaViewMode): ReactNode {
  return (
    <WishlistItemGrid
      {...IDLE_WISHLIST_GRID}
      items={wishlistItems}
      viewMode={viewMode}
      totalCount={wishlistItems.length}
    />
  );
}

function listDetail(viewMode: MediaViewMode): ReactNode {
  return (
    <ListMemberGrid
      {...IDLE_LIST_GRID}
      members={members}
      viewMode={viewMode}
      totalCount={members.length}
    />
  );
}

const collectionProps = {
  ids: ownedItems.map(({ id }) => id),
  heights: new RowHeights(),
  rowSelection: {},
  onToggleSelection: () => {},
  onEditCollectionItem: noop,
  onDeleteCollectionItems: noop,
  onAddCollectionItemsToOrder: noop,
  onAddCollectionItemsToNewOrder: noop,
  currency: "JPY",
  dateFormat: "MM/DD/YYYY",
  isLoading: false,
} as const;

const ordersProps = {
  ids: orders.map(({ orderId }) => orderId),
  heights: new RowHeights(),
  rowSelection: {},
  onToggleSelection: () => {},
  onEditOrder: noop,
  onDeleteOrders: noop,
  currency: "JPY",
  dateFormat: "MM/DD/YYYY",
  isLoading: false,
} as const;

async function renderScreen(ui: ReactNode, storage: Readonly<Record<string, string>> = {}) {
  for (const [key, value] of Object.entries(storage))
    localStorage.setItem(key, JSON.stringify(value));
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  for (const saved of orders) client.setQueryData(orderReads.row.key(saved.orderId), saved);
  for (const item of ownedItems) client.setQueryData(collection.row.key(item.id), item);
  const search = itemDatabaseSearchSchema.parse({});
  client.setQueryData(searches.itemDatabasePages.key(search), {
    pages: [
      {
        items: [
          {
            itemId: wishlistItem.itemId,
            externalId: 123,
            title: wishlistItem.title,
            image,
            category: wishlistItem.category,
            latestRelease: wishlistItem.latestRelease,
          },
        ],
        totalCount: 1,
      },
    ],
    pageParams: [0],
  });
  client.setQueryData(["lists", "overview"], {
    pages: [
      {
        items: [{ id: "list-1", title: "Miku", description: null, position: 0, images: [image] }],
        totalCount: 1,
      },
    ],
    pageParams: [0],
  });
  client.setQueryData(calendar.releases.key({ month: 1, year: 2026 }), {
    releaseCalendar: { releases: [releaseItem] },
  });
  client.setQueryData(analytics.sectionItems.key(analyticsItems), {
    items: [{ id: "item-1", externalId: 123, title: calendarItem.title, image }, bare],
    totalCount: 2,
  });
  client.setQueryData(analytics.sectionRelationships.key(analyticsRelationships), {
    items: [
      {
        id: "character-1",
        name: "Hatsune Miku",
        itemCount: 1,
        previewItems: [
          { id: "item-1", externalId: 123, title: calendarItem.title, image },
          { ...bare, image },
        ],
      },
    ],
    totalCount: 1,
  });
  client.setQueryData(
    expenses.shopExpansion.key({ shopId: expenseShop.id, filters: { scope: expenseShop.scope } }),
    {
      scope: "collection",
      items: [
        {
          collectionId: "collection-1",
          itemId: "item-1",
          externalId: 123,
          title: calendarItem.title,
          image,
        },
        { ...bare, collectionId: "collection-2", itemId: bare.id },
      ],
    },
  );
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    component: Outlet,
    beforeLoad: () => ({ session: { user: { currency: "JPY", dateFormat: "MM/DD/YYYY" } } }),
  });
  const route = createRoute({
    getParentRoute: () => app,
    path: "/items",
    validateSearch: itemDatabaseSearchSchema,
    component: () => ui,
  });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([route])]),
    history: createMemoryHistory({ initialEntries: ["/items"] }),
  });
  await router.load();
  return render(
    <QueryClientProvider client={client}>
      <OrderPendingContext
        value={{ isOrderPending: () => false, isCollectionItemPending: () => false }}
      >
        <CollectionPendingContext value={{ isItemPending: () => false }}>
          <RouterProvider router={router} />
        </CollectionPendingContext>
      </OrderPendingContext>
    </QueryClientProvider>,
  );
}

type Surface = "card" | "gallery" | "row" | "panel";

const LANGUAGE = {
  card: { on: "image", changes: [{ target: "::after", property: "border-color" }] },
  gallery: {
    on: "image",
    changes: [{ target: "::after", property: "border-color" }],
  },
  row: { on: "tile", changes: [{ target: "self", property: "background-color" }] },
  panel: { on: "tile", changes: [{ target: "self", property: "border-color" }] },
} as const satisfies Record<
  Surface,
  { readonly on: "tile" | "image"; readonly changes: readonly Change[] }
>;

const SCREENS: readonly {
  readonly name: string;
  readonly surface: Surface;
  readonly hasFloatingControls: boolean;
  readonly ui: () => ReactNode;
  readonly storage?: Readonly<Record<string, string>>;
  readonly select?: string;
}[] = [
  { name: "Wishlist grid", surface: "card", hasFloatingControls: true, ui: () => wishlist("grid") },
  {
    name: "Item Database grid",
    surface: "card",
    hasFloatingControls: false,
    ui: () => <ItemDatabase />,
    storage: { "item-database:viewMode": "grid" },
  },
  {
    name: "List detail grid",
    surface: "card",
    hasFloatingControls: true,
    ui: () => listDetail("grid"),
  },
  {
    name: "Collection cards",
    surface: "card",
    hasFloatingControls: true,
    ui: () => <CollectionCardGrid {...collectionProps} cardWidth={200} locale="en-US" />,
  },
  {
    name: "Orders cards",
    surface: "card",
    hasFloatingControls: true,
    ui: () => <OrdersCardGrid {...ordersProps} cardWidth={200} locale="en-US" />,
  },
  {
    name: "Dashboard order card",
    surface: "panel",
    hasFloatingControls: false,
    ui: () => (
      <OrderKanban
        orders={[kanbanOrder]}
        {...uncutColumns([kanbanOrder])}
        isLoading={false}
        currency="JPY"
        dateFormat="MM/DD/YYYY"
      />
    ),
    select: '[data-slot="kanban-item-handle"] > *',
  },
  {
    name: "Wishlist gallery",
    surface: "gallery",
    hasFloatingControls: true,
    ui: () => wishlist("gallery"),
  },
  {
    name: "Item Database gallery",
    surface: "gallery",
    hasFloatingControls: false,
    ui: () => <ItemDatabase />,
    storage: { "item-database:viewMode": "gallery" },
  },
  {
    name: "List detail gallery",
    surface: "gallery",
    hasFloatingControls: true,
    ui: () => listDetail("gallery"),
  },
  ...(["square", "masonry"] as const).flatMap((galleryLayout) => [
    {
      name: `Collection ${galleryLayout} gallery`,
      surface: "gallery" as const,
      hasFloatingControls: true,
      ui: () => (
        <CollectionGalleryGrid {...collectionProps} tileSize={180} galleryLayout={galleryLayout} />
      ),
    },
    {
      name: `Orders ${galleryLayout} gallery`,
      surface: "gallery" as const,
      hasFloatingControls: true,
      ui: () => <OrdersGalleryGrid {...ordersProps} tileSize={180} galleryLayout={galleryLayout} />,
    },
  ]),
  {
    name: "Analytics section items",
    surface: "gallery",
    hasFloatingControls: false,
    ui: () => <ExpandedRowContent row={analyticsRow} sectionName={analyticsItems.sectionName} />,
  },
  {
    name: "Analytics shared item previews",
    surface: "gallery",
    hasFloatingControls: false,
    ui: () => (
      <SectionRelationships match={analyticsRow.id} sectionName={analyticsItems.sectionName} />
    ),
  },
  {
    name: "Expenses recent owned items",
    surface: "gallery",
    hasFloatingControls: false,
    ui: () => (
      <ShopTableRowExpansion
        row={expenseShop}
        filters={{}}
        currency="JPY"
        locale="en-US"
        dateFormat="MM/DD/YYYY"
      />
    ),
  },
  { name: "Wishlist list", surface: "row", hasFloatingControls: false, ui: () => wishlist("list") },
  {
    name: "Item Database list",
    surface: "row",
    hasFloatingControls: false,
    ui: () => <ItemDatabase />,
    storage: { "item-database:viewMode": "list" },
  },
  {
    name: "List detail list",
    surface: "row",
    hasFloatingControls: false,
    ui: () => listDetail("list"),
  },
  {
    name: "Lists list",
    surface: "row",
    hasFloatingControls: false,
    ui: () => (ListsScreen ? <ListsScreen /> : null),
    storage: { "lists:viewMode": "list" },
  },
  {
    name: "Calendar item row",
    surface: "row",
    hasFloatingControls: false,
    ui: () => <CalendarItemRow item={calendarItem} currency="JPY" />,
    select: "a",
  },
  {
    name: "Calendar order row",
    surface: "row",
    hasFloatingControls: false,
    ui: () => <CalendarOrderRow order={calendarOrder} currency="JPY" locale="en-US" />,
    select: "a",
  },
  {
    name: "Dashboard release row",
    surface: "row",
    hasFloatingControls: false,
    ui: () => <ReleaseCalendar currency="JPY" month={1} year={2026} />,
    select: 'a[href^="/item/"]',
  },
  {
    name: "Expenses order row",
    surface: "row",
    hasFloatingControls: false,
    ui: () => (
      <ExpenseOrderRow order={expenseOrder} currency="JPY" locale="en-US" dateFormat="MM/DD/YYYY" />
    ),
    select: "a",
  },
  {
    name: "Analytics and expenses table row",
    surface: "row",
    hasFloatingControls: false,
    ui: () => <TableRow />,
    select: "tbody tr",
  },
  {
    name: "Collection, Orders and order item table row",
    surface: "row",
    hasFloatingControls: false,
    ui: () => <GridRow />,
    select: "tbody tr",
  },
];

function splitVariants(className: string) {
  const variants: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of className) {
    if (char === "[" || char === "(") depth += 1;
    if (char === "]" || char === ")") depth -= 1;
    if (char === ":" && depth === 0) {
      variants.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  return { variants, utility: current };
}

const PROPERTY_BY_PREFIX = [
  ["bg-", "background-color"],
  ["border-", "border-color"],
  ["text-", "color"],
  ["-outline-offset-", "outline-offset"],
  ["outline-offset-", "outline-offset"],
  ["outline-(", "outline-color"],
  ["outline-", "outline-width"],
] as const;

type Change = { readonly target: "self" | "::after"; readonly property: string };

function targetOf(variants: readonly string[]): Change["target"] {
  return variants.includes("after") ? "::after" : "self";
}

function hoverChanges(element: Element): Change[] {
  return [...element.classList].flatMap((className) => {
    const { variants, utility } = splitVariants(className);
    if (!variants.some((variant) => /^(?:group-)?hover(?:\/|$)/.test(variant))) return [];
    const property =
      PROPERTY_BY_PREFIX.find(([prefix]) => utility.startsWith(prefix))?.[1] ?? utility;
    return [{ target: targetOf(variants), property }];
  });
}

function hoverClasses(element: Element): string[] {
  return [...element.classList]
    .filter((className) =>
      splitVariants(className).variants.some((variant) => /^(?:group-)?hover/.test(variant)),
    )
    .toSorted();
}

function motionClasses(element: Element): string[] {
  return [...element.classList].filter((className) =>
    /^(?:transition|duration-|ease-|delay-)/.test(splitVariants(className).utility),
  );
}

function tokens(element: Element): string[] {
  return [...element.className.matchAll(/\((--[\w-]+)\)/g)].map((match) => match[1] ?? "");
}

const css = readFileSync(new URL("../index.css", import.meta.url), "utf-8");

function treeTokens(element: Element): Set<string> {
  const defined = new Set<string>();
  for (let node: Element | null = element; node; node = node.parentElement) {
    for (const className of node.classList) {
      const name = /^\[(--[\w-]+):/.exec(splitVariants(className).utility)?.[1];
      if (name) defined.add(name);
    }
    for (const match of (node.getAttribute("style") ?? "").matchAll(/(--[\w-]+)\s*:/g)) {
      defined.add(match[1] ?? "");
    }
  }
  return defined;
}

function declarations(selector: string): ReadonlyMap<string, string> {
  const start = css.indexOf(`${selector} {`);
  const block = css.slice(start, css.indexOf("\n}", start));
  return new Map(
    [...block.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm)].map((match) => [
      match[1] ?? "",
      match[2]?.trim() ?? "",
    ]),
  );
}

function isTranslucent(color: string | undefined): boolean {
  if (color === undefined) return false;
  const alpha = /\/\s*([\d.]+)\s*\)$/.exec(color)?.[1];
  return /\btransparent\b/.test(color) || (alpha !== undefined && Number(alpha) < 1);
}

const THEMES = { light: declarations(":root,\n.light"), dark: declarations(".dark") };
const SHARED = new Set(
  [":root", "@theme static", "@theme inline"].flatMap((selector) => [
    ...declarations(selector).keys(),
  ]),
);

async function surfaces(screen: (typeof SCREENS)[number]): Promise<Element[]> {
  const { container } = await renderScreen(screen.ui(), screen.storage);
  const tiles = [...container.querySelectorAll(screen.select ?? ".group\\/item")];
  expect(tiles.length).toBeGreaterThan(0);
  if (LANGUAGE[screen.surface].on === "tile") return tiles;
  return tiles.map((tile) => {
    const imageElement = tile.querySelector("a")?.firstElementChild;
    if (!imageElement) throw new Error(`${screen.name} tile has no image inside its link`);
    expect(hoverChanges(tile)).toEqual([]);
    return imageElement;
  });
}

describe.each(SCREENS)("$name", (screen) => {
  const language = LANGUAGE[screen.surface];

  test("hover changes only the surface's own colours and edge, instantly", async () => {
    for (const element of await surfaces(screen)) {
      const byProperty = (a: Change, b: Change) => a.property.localeCompare(b.property);
      expect(hoverChanges(element).toSorted(byProperty)).toEqual(
        language.changes.toSorted(byProperty),
      );
      expect(motionClasses(element)).toEqual([]);
    }
  });

  test("every token the surface reads is defined in light and dark", async () => {
    for (const element of await surfaces(screen)) {
      const local = treeTokens(element);
      for (const token of tokens(element)) {
        const unthemed =
          !THEMES.light.has(token) &&
          !THEMES.dark.has(token) &&
          (local.has(token) || SHARED.has(token));
        expect({
          token,
          light: unthemed || THEMES.light.has(token),
          dark: unthemed || THEMES.dark.has(token),
        }).toEqual({ token, light: true, dark: true });
      }
    }
  });
});

test.each(["card", "gallery"] as const)(
  "every %s surface takes the same hover classes",
  async (surface) => {
    const classes = new Set<string>();
    for (const screen of SCREENS.filter((candidate) => candidate.surface === surface)) {
      for (const element of await surfaces(screen)) classes.add(hoverClasses(element).join(" "));
      cleanup();
      localStorage.clear();
    }
    expect([...classes]).toHaveLength(1);
  },
);

test.each([
  [
    "Collection cards",
    () => <CollectionCardGrid {...collectionProps} isLoading cardWidth={200} locale="en-US" />,
  ],
  [
    "Collection gallery",
    () => (
      <CollectionGalleryGrid {...collectionProps} isLoading tileSize={180} galleryLayout="square" />
    ),
  ],
  [
    "Orders gallery",
    () => <OrdersGalleryGrid {...ordersProps} isLoading tileSize={180} galleryLayout="square" />,
  ],
] as const)("%s loading placeholders take no hover", async (_name, ui) => {
  const { container } = await renderScreen(ui());
  const placeholders = container.querySelectorAll('[data-slot="skeleton"]');
  expect(placeholders.length).toBeGreaterThan(0);
  for (const element of container.querySelectorAll("*")) expect(hoverClasses(element)).toEqual([]);
});

const SCREENS_WITH_BARS = SCREENS.filter((screen) => screen.hasFloatingControls);

test.each(SCREENS_WITH_BARS)("$name control bars take no backdrop filter", async (screen) => {
  const { container } = await renderScreen(screen.ui(), screen.storage);
  const bars = container.querySelectorAll('[data-slot="item-controls"]');
  expect(bars.length).toBeGreaterThan(0);
  for (const bar of bars) {
    for (const element of [bar, ...bar.querySelectorAll("*")]) {
      expect([...element.classList].filter((name) => name.includes("backdrop-"))).toEqual([]);
    }
  }
});

test("Settings theme cards take a card's hover and show the choice in their radio dot", async () => {
  const wishlistGrid = SCREENS.find((screen) => screen.name === "Wishlist grid");
  if (!wishlistGrid) throw new Error("no Wishlist grid screen");
  const [card] = await surfaces(wishlistGrid);
  if (!card) throw new Error("no Wishlist card");
  const cardHover = hoverClasses(card);
  cleanup();

  const { container } = await renderScreen(<Appearance />);
  const themes = [...container.querySelectorAll('[role="radio"]')];
  expect(themes).toHaveLength(3);
  for (const theme of themes) {
    const preview = theme.firstElementChild;
    if (!preview) throw new Error("theme card has no preview");
    expect(hoverClasses(preview)).toEqual(cardHover);
    expect(motionClasses(preview)).toEqual([]);
    expect([...theme.classList].some((name) => name.startsWith("data-checked:ring"))).toBe(false);
    expect(theme.classList).toContain("group/item");
    expect(theme.querySelector('[class~="group-data-checked/item:bg-primary"]')).not.toBeNull();
  }
});

test("a row hovers to a translucent tint and nothing else, in both themes", async () => {
  for (const screen of SCREENS.filter((candidate) => candidate.surface === "row")) {
    for (const element of await surfaces(screen)) {
      expect(hoverClasses(element)).toEqual(["hover:bg-(--row-hover)"]);
    }
    cleanup();
    localStorage.clear();
  }
  for (const theme of Object.values(THEMES)) {
    expect(isTranslucent(theme.get("--row-hover"))).toBe(true);
  }
});

test("a Lists folder card takes no hover of its own, so its peek is its hover", async () => {
  const { container } = await renderScreen(ListsScreen ? <ListsScreen /> : null, {
    "lists:viewMode": "grid",
  });
  const folders = [...container.querySelectorAll("[data-folder-host]")];
  expect(folders.length).toBeGreaterThan(0);
  for (const folder of folders) {
    expect(hoverClasses(folder)).toEqual([]);
    expect(motionClasses(folder)).toEqual([]);
  }
});

const GALLERIES = SCREENS.filter(
  (screen) => screen.surface === "gallery" && !screen.name.startsWith("Item Database"),
);

describe.each(GALLERIES)("$name", (screen) => {
  const titles = screen.name.startsWith("Orders")
    ? orders.map(({ title }) => title)
    : [wishlistItem.title, bare.title];

  test("names each image link by its title alone", async () => {
    await renderScreen(screen.ui(), screen.storage);
    for (const title of titles) {
      expect(page.getAllByRole("link", { name: title }).length).toBeGreaterThan(0);
      const padded = (name: string) => name.includes(title) && name !== title;
      const paddedLinks = page.queryAllByRole("link", { name: padded });
      expect(paddedLinks.map((link) => link.getAttribute("href"))).toEqual([]);
    }
  });
});
