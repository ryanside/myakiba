import { describe, expect, test } from "bun:test";
import { cleanup, screen } from "@testing-library/react";
import { elapse } from "../../test/fake-time";
import {
  COLLECTION,
  everyReadLands,
  fakeServer,
  ITEM,
  newTab,
  open,
  openScreen,
  ORDER,
  ORDERS,
  press,
  readAgain,
  shows,
  startItemEdits,
  type,
} from "../../test/item-edit";

startItemEdits();

describe("a failed item edit puts back its own field alone", () => {
  const total = () => screen.getByText("Total").parentElement?.textContent;

  test("on an Order's page, a title saved meanwhile stays before the refetch answers", async () => {
    const server = fakeServer();
    const user = await open(ORDER);

    await type(user, "$10.00, edit Price", "12.50");
    const price = await server.write(0);
    await type(user, "Alpha, edit Order title", "Beta");
    server.reads.answer = "never";
    await server.answer(1);
    expect(total()).toContain("$12.50");
    await price.answer(500);

    expect(total()).toContain("$10.00");
    expect(screen.getByRole("heading", { name: "Beta" })).toBeTruthy();
  });

  test("on an Order's page, the total keeps a price saved meanwhile before the refetch answers", async () => {
    const server = fakeServer();
    const user = await open(ORDER);

    await type(user, "1, edit Count", "2");
    const count = await server.write(0);
    await type(user, "$10.00, edit Price", "12.50");
    server.reads.answer = "never";
    await server.answer(1);
    await count.answer(500);

    expect(total()).toContain("$12.50");
  });

  test.each([
    ["saved", 200, "$15.00"],
    ["failed", 500, "$10.00"],
  ])(
    "on an Order's page, a %s price counts in full in a total that never held a price waiting on Collection",
    async (_, status, settled) => {
      const server = fakeServer();
      const user = await open(COLLECTION);
      await type(user, "$10.00, edit Price", "12.50");
      const onCollection = await server.write(0);
      cleanup();
      const page = await openScreen(ORDER);
      expect(total()).toContain("$10.00");

      await type(page.user, "$12.50, edit Price", "15.00");
      const onOrder = await server.write(1);
      expect(total()).toContain("$15.00");
      server.reads.answer = "never";
      await onOrder.answer(status);
      await onCollection.answer(500);
      expect(total()).toContain(settled);
    },
  );

  test.each([
    ["saved", 200, "$0.00"],
    ["refused, and every read after it", 500, "$10.00"],
  ])(
    "on an Order's page, a removal takes out only the price its total counted, not one waiting on Collection: both %s",
    async (_, status, settled) => {
      const server = fakeServer();
      const user = await open(COLLECTION);
      await type(user, "$10.00, edit Price", "12.50");
      const onCollection = await server.write(0);
      cleanup();
      const page = await openScreen(ORDER);
      expect(total()).toBe("Total$10.00");

      await page.user.click(screen.getByRole("button", { name: "Open menu" }));
      await page.user.click(await screen.findByText("Remove item"));
      const removal = await server.write(1);
      expect(total()).toBe("Total$0.00");

      server.reads.answer = status === 200 ? "never" : "error";
      await removal.answer(status);
      expect(total()).toBe(`Total${settled}`);
      await onCollection.answer(status);
      await elapse(50);
      expect(total()).toBe(`Total${settled}`);
    },
  );

  test("in the Collection table, a price saved meanwhile stays when the refetch fails", async () => {
    const server = fakeServer();
    const user = await open(COLLECTION);

    await type(user, "AmiAmi, edit Shop", "Solaris");
    const shop = await server.write(0);
    await type(user, "$10.00, edit Price", "12.50");
    server.reads.answer = "error";
    await server.answer(1);
    await shop.answer(500);

    await shows("AmiAmi, edit Shop");
    await shows("$12.50, edit Price");
  });

  test("in the Collection table, a Shop read since the edit stays when the refetch fails", async () => {
    const server = fakeServer();
    const user = await open(COLLECTION);

    await type(user, "AmiAmi, edit Shop", "Solaris");
    const shop = await server.write(0);
    server.item.shop = "Mandarake";
    await readAgain();
    server.reads.answer = "error";
    await shop.answer(500);

    await shows("Mandarake, edit Shop");
  });

  test("on an Order's page, a price read since the edit stays before the refetch answers", async () => {
    const server = fakeServer();
    const user = await open(ORDER);

    await type(user, "$10.00, edit Price", "12.50");
    const price = await server.write(0);
    server.item.price = 1500;
    server.order.total = 1500;
    await readAgain();
    server.reads.answer = "never";
    await price.answer(500);

    expect(total()).toContain("$15.00");
  });
});

test.each([
  ["saved", 200, "$12.50"],
  ["failed", 500, "$10.00"],
] as const)(
  "an item's price edited from the Orders list moves its Order's total at once, and a %s one leaves the right total",
  async (_outcome, status, settled) => {
    const server = fakeServer();
    const user = await open(ORDERS);
    const orderRow = () => screen.getByRole("button", { name: "Collapse row" }).closest("tr");
    expect(orderRow()?.textContent).toContain("$10.00");

    await type(user, "$10.00, edit Price", "12.50");
    const price = await server.write(0);
    expect(orderRow()?.textContent).toContain("$12.50");
    server.reads.answer = "never";
    await price.answer(status);

    expect(orderRow()?.textContent).toContain(settled);
  },
);

describe.each([
  ["saves", 200, "$12.50"],
  ["fails", 500, "$10.00"],
] as const)(
  "a price edit that %s after the old price was read again",
  (_outcome, status, settled) => {
    const both = (price: string) => ({ shown: price, opensOn: price });

    test("shows in the Collection table through a search and after it is cleared", async () => {
      const server = fakeServer();
      await open(COLLECTION);
      cleanup();
      const table = await openScreen(COLLECTION);
      await type(table.user, "$10.00, edit Price", "12.50");
      const price = await server.write(0);

      await table.goTo("/collection?search=Miku");
      expect(await table.price()).toEqual(both("$12.50"));
      await table.goTo("/collection?search=Luka");
      expect(screen.queryByText("Hatsune Miku")).toBeNull();
      await table.goTo(COLLECTION);
      expect(await table.price()).toEqual(both("$12.50"));
      await readAgain();
      expect(await table.price()).toEqual(both("$12.50"));

      server.reads.answer = "never";
      await price.answer(status);
      expect(await table.price()).toEqual(both(settled));
    });

    test.each([
      ["cards", "grid", "square"],
      ["the gallery", "gallery", "square"],
      ["the masonry gallery", "gallery", "masonry"],
    ])("shows in %s of a search", async (_name, viewMode, galleryLayout) => {
      const server = fakeServer();
      const user = await open(COLLECTION);
      await type(user, "$10.00, edit Price", "12.50");
      const price = await server.write(0);

      localStorage.setItem("collection:viewMode", JSON.stringify(viewMode));
      localStorage.setItem("collection:galleryLayout", JSON.stringify(galleryLayout));
      const tiles = await openScreen("/collection?search=Miku");
      expect(await tiles.price()).toEqual(both("$12.50"));

      server.reads.answer = "never";
      await price.answer(status);
      expect(await tiles.price()).toEqual(both(settled));
    });

    test("shows on an Order's page through a new sort, and counts in its total once", async () => {
      const server = fakeServer();
      await open(ORDER);
      cleanup();
      const page = await openScreen(ORDER);
      const total = () => screen.getByText("Total").parentElement?.textContent;
      await type(page.user, "$10.00, edit Price", "12.50");
      const price = await server.write(0);

      await press(page.user, "Count");
      await page.user.click(await screen.findByText("Asc"));
      await everyReadLands();
      expect(server.itemSorts).toContain("count");
      expect(await page.price()).toEqual(both("$12.50"));
      expect(total()).toContain("$12.50");
      await readAgain(["orderItems"]);
      expect(await page.price()).toEqual(both("$12.50"));
      expect(total()).toContain("$12.50");

      server.reads.answer = "never";
      await price.answer(status);
      expect(await page.price()).toEqual(both(settled));
      expect(total()).toContain(settled);
    });

    test("shows in the Order's row on the Orders page through a read of its items", async () => {
      const server = fakeServer();
      newTab();
      const list = await openScreen(ORDERS);
      await type(list.user, "$10.00, edit Price", "12.50");
      const price = await server.write(0);

      await readAgain(["orderItems"]);
      expect(await list.price()).toEqual(both("$12.50"));

      server.reads.answer = "never";
      await price.answer(status);
      expect(await list.price()).toEqual(both(settled));
    });

    test("shows on the Item's page, opened while it saves", async () => {
      const server = fakeServer();
      const user = await open(COLLECTION);
      await type(user, "$10.00, edit Price", "12.50");
      const price = await server.write(0);

      const itemPage = await openScreen(ITEM);
      expect(await itemPage.price()).toEqual(both("$12.50"));

      server.reads.answer = "never";
      await price.answer(status);
      expect(await itemPage.price()).toEqual(both(settled));
    });
  },
);

test("of two prices saving at once, the newer shows until both have answered, whichever answers first", async () => {
  const server = fakeServer();
  newTab();
  const table = await openScreen(COLLECTION);
  await type(table.user, "$10.00, edit Price", "12.50");
  await type(table.user, "$12.50, edit Price", "15.00");
  const older = await server.write(0);
  const newer = await server.write(1);

  await newer.answer();
  expect(await table.price()).toEqual({ shown: "$15.00", opensOn: "$15.00" });
  server.reads.answer = "never";
  await older.answer();
  expect(await table.price()).toEqual({ shown: "$15.00", opensOn: "$15.00" });
});
