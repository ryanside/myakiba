import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, configure, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import * as z from "zod";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import { searchSchema } from "@myakiba/contracts/orders/schema";
import { CollectionDataGrid } from "@/components/collection/collection-data-grid";
import OrdersDataGrid from "@/components/orders/orders-data-grid";
import { Layout } from "@/components/settings/layout";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { order } from "../../test/order";
import { answerCollection } from "../../test/collection-list";
import { answerOrders } from "../../test/orders-list";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(30_000);

const PHONE = 360;
const DESKTOP = 1280;

const realWidth = window.innerWidth;
const resizeTo = (width: number) => act(() => window.happyDOM.setInnerWidth(width));

let queryClient = new QueryClient();

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  stubFetch((request) => {
    const url = new URL(request.url);
    return url.pathname.startsWith("/api/orders/")
      ? answerOrders(url, [order])
      : answerCollection(url, []);
  });
});

afterEach(() => {
  cleanup();
  queryClient.clear();
  localStorage.clear();
  window.happyDOM.setInnerWidth(realWidth);
});

const PAGES = [
  { path: "/orders", component: OrdersDataGrid, validateSearch: searchSchema },
  { path: "/collection", component: CollectionDataGrid, validateSearch: collectionSearchSchema },
  { path: "/settings", component: Layout, validateSearch: z.object({}) },
] as const;

const open = (path: (typeof PAGES)[number]["path"]) => renderAppRoute(path, PAGES, queryClient);

async function shownView() {
  const pressed = await screen.findByRole("button", { name: /view$/, pressed: true });
  const isTable = screen.queryAllByRole("table").length > 0;
  return { view: pressed.getAttribute("aria-label"), isTable };
}

const CARDS = { view: "Grid view", isTable: false };
const TABLE = { view: "Compact table view", isTable: true };

describe.each([
  { path: "/orders", name: "Orders", key: "orders:viewMode" },
  { path: "/collection", name: "Collection", key: "collection:viewMode" },
] as const)("$name", ({ path, name, key }) => {
  test("opens on cards on a phone, and saves nothing by doing so", async () => {
    resizeTo(PHONE);
    await open(path);

    expect(await shownView()).toEqual(CARDS);
    expect(localStorage.getItem(key)).toBeNull();
  });

  test("opens on the compact table on a wide screen", async () => {
    resizeTo(DESKTOP);
    await open(path);

    expect(await shownView()).toEqual(TABLE);
  });

  test("opens a phone on the view it saved", async () => {
    resizeTo(PHONE);
    localStorage.setItem(key, JSON.stringify("compact"));
    await open(path);

    expect(await shownView()).toEqual(TABLE);
  });

  test("keeps its view when the window changes width, until it opens again", async () => {
    // happy-dom tells a media query only of a change away from not matching, so this starts wide.
    resizeTo(DESKTOP);
    await open(path);
    resizeTo(PHONE);
    expect(await shownView()).toEqual(TABLE);

    cleanup();
    await open(path);
    expect(await shownView()).toEqual(CARDS);
  });

  test("keeps keyboard focus on its row in Settings when the window changes width", async () => {
    resizeTo(DESKTOP);
    await open("/settings");
    const option = within(screen.getByRole("group", { name: `${name} view` })).getByRole("button", {
      name: "Gallery",
    });
    act(() => option.focus());
    resizeTo(PHONE);

    expect(document.activeElement === option).toBe(true);
  });

  test("shows in Settings as the view it would open in, at any width", async () => {
    const chosen = () =>
      within(screen.getByRole("group", { name: `${name} view` })).getByRole("button", {
        pressed: true,
      }).textContent;
    resizeTo(DESKTOP);
    await open("/settings");
    expect(chosen()).toBe("Compact");

    resizeTo(PHONE);
    expect(chosen()).toBe("Grid");
    resizeTo(DESKTOP);
    expect(chosen()).toBe("Compact");

    await userEvent.setup({ delay: null }).click(
      within(screen.getByRole("group", { name: `${name} view` })).getByRole("button", {
        name: "Table",
      }),
    );
    resizeTo(PHONE);
    expect(chosen()).toBe("Table");
  });
});
