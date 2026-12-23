import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { ordersPageSearchSchema } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import type { RouteComponent } from "@tanstack/react-router";
import { Route as OrderRoute } from "@/routes/(app)/orders_.$id";
import { Route as OrdersRoute } from "@/routes/(app)/orders";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { order as baseOrder } from "../../test/order";
import { answerOrderItems, answerOrders, readsOrderItems } from "../../test/orders-list";

setDefaultTimeout(20_000);

let queryClient = new QueryClient();

afterEach(() => {
  cleanup();
  queryClient.clear();
  localStorage.clear();
});

const PAGES = [
  {
    path: "/orders",
    component: OrdersRoute.options.component as RouteComponent,
    validateSearch: ordersPageSearchSchema,
  },
  {
    path: "/orders_/$id",
    component: OrderRoute.options.component as RouteComponent,
    validateSearch: ordersPageSearchSchema,
  },
] as const;

const settle = () => act(() => Bun.sleep(10));
const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** One Order that costs $60.00, $10.00 of it shipping. A read answers with what it holds when asked. */
function fakeServer() {
  const saved: Order = {
    ...baseOrder,
    orderId: "od-alpha",
    title: "Alpha",
    shippingFee: 1000,
    total: 6000,
  };
  const saves: { readonly sent: object; readonly answer: (status: number) => void }[] = [];
  const reads = { held: null as Promise<null> | null, status: 200 };

  stubFetch(async (request) => {
    const { pathname } = new URL(request.url);
    if (request.method === "PUT") {
      const { order, fill } = (await request.json()) as {
        readonly order?: Partial<Order>;
        readonly fill?: { readonly value: boolean };
      };
      const sent = order ?? { paid: fill?.value };
      return new Promise<Response>((resolve) => {
        saves.push({
          sent,
          answer: (status) => {
            if (status === 200) {
              const before = saved.shippingFee + saved.taxes;
              Object.assign(saved, sent);
              saved.total += saved.shippingFee + saved.taxes - before;
            }
            resolve(new Response("Answered", { status }));
          },
        });
      });
    }
    if (pathname.includes("/lists/targets")) return Response.json({ lists: [] });
    if (pathname.endsWith("/item-releases")) return Response.json([]);
    const url = new URL(request.url);
    if (readsOrderItems(url)) return answerOrderItems(url);
    const order = { ...saved };
    const { held, status } = reads;
    if (held) await held;
    if (status !== 200) return new Response("Failed", { status });
    if (pathname.endsWith("/orders/od-alpha")) return Response.json(order);
    return answerOrders(new URL(request.url), [order]);
  });
  return { saved, saves, reads };
}

/** One screen of the tab: the Order's page or the Orders table. */
async function open(url: string, feeLabel: string) {
  const { container, goTo } = await renderAppRoute(url, PAGES, queryClient);
  const feeTrigger = () =>
    [...container.querySelectorAll("button")].find((button) =>
      button.getAttribute("aria-label")?.endsWith(`, edit ${feeLabel}`),
    );
  const shown: string[] = [];
  const record = () => {
    const text = feeTrigger()?.textContent;
    if (text && text !== shown.at(-1)) shown.push(text);
  };
  new MutationObserver(record).observe(container, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  /** Opens the fee's editor. */
  const openFee = () => {
    const trigger = feeTrigger();
    if (!trigger) throw new Error(`${url} shows no ${feeLabel}`);
    fireEvent.click(trigger);
    return within(container).getByRole<HTMLInputElement>("textbox", { name: feeLabel });
  };
  return {
    container,
    goTo: (next: string) => act(async () => goTo(next)),
    fee: () => feeTrigger()?.textContent,
    /** Each amount the page has shown, in order. */
    shown,
    loaded: async () => {
      await waitFor(() => expect(feeTrigger()).toBeTruthy());
      record();
    },
    /** Saves a fee, which the closed cell must show at once, before the browser can paint. */
    setFee: (cents: number) => {
      const editor = openFee();
      fireEvent.change(editor, { target: { value: `${cents / 100}` } });
      fireEvent.keyDown(editor, { key: "Enter" });
      expect(feeTrigger()?.textContent).toBe(dollars(cents));
    },
    opensOn: () => {
      const editor = openFee();
      const { value } = editor;
      fireEvent.keyDown(editor, { key: "Escape" });
      return value;
    },
  };
}

const WHOLE_LIST = "/orders";
const FILTERED_LIST = '/orders?shop=["AmiAmi"]&sort=total';
const openTable = (url: string) => open(url, "Shipping fee");
const openPage = () => open("/orders_/od-alpha", "Shipping");

const OTHER_PLACES = {
  "the Order's page, already open": { opens: openPage, late: false },
  "the Order's page, opened while the first edit saves": { opens: openPage, late: true },
  "another filtered list, opened while the first edit saves": {
    opens: () => openTable("/orders?sort=shop"),
    late: true,
  },
} as const;

type Outcome = "succeeds" | "fails";
type Case = {
  readonly list: "whole" | "filtered";
  readonly other: keyof typeof OTHER_PLACES;
  readonly first: Outcome;
  readonly second: Outcome | "is not made";
  readonly refetch: Outcome;
};

const OUTCOMES = ["succeeds", "fails"] as const;
const CASES = (["whole", "filtered"] as const).flatMap((list) =>
  (Object.keys(OTHER_PLACES) as Case["other"][]).flatMap((other) =>
    OUTCOMES.flatMap((first) =>
      ([...OUTCOMES, "is not made"] as const).flatMap((second) =>
        OUTCOMES.flatMap((refetch): Case[] =>
          // A place whose first read and refetch both fail has no Order to show.
          OTHER_PLACES[other].late && refetch === "fails"
            ? []
            : [{ list, other, first, second, refetch }],
        ),
      ),
    ),
  ),
);

const statusOf = (outcome: Outcome) => (outcome === "succeeds" ? 200 : 500);

beforeEach(() => {
  localStorage.setItem("orders:viewMode", JSON.stringify("table"));
  localStorage.setItem("orders:columnVisibility", JSON.stringify({ shippingFee: true }));
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

test.each(CASES)(
  "on the $list list and $other: the first edit $first, the second $second and the refetch $refetch",
  async (row) => {
    const { saved, saves, reads } = fakeServer();
    const { opens, late } = OTHER_PLACES[row.other];
    const table = await openTable(row.list === "whole" ? WHOLE_LIST : FILTERED_LIST);
    await table.loaded();
    const places = [table];
    if (!late) {
      const other = await opens();
      await other.loaded();
      places.push(other);
    }
    const expectShown = (cents: number) => {
      for (const { fee, container, opensOn } of places) {
        expect(fee()).toBe(dollars(cents));
        expect(container.textContent).toContain(dollars(5000 + cents));
        expect(opensOn()).toBe(dollars(cents));
      }
    };

    // Each amount the pages should show, in order.
    const chosen = [1000, 2000];
    table.setFee(2000);
    await settle();
    expectShown(2000);
    const lateRead = Promise.withResolvers<null>();
    if (late) {
      reads.held = lateRead.promise;
      places.push(await opens());
      await settle();
      reads.held = null;
    }
    if (row.second !== "is not made") {
      (late ? table : places.at(-1))?.setFee(3000);
      await settle();
      chosen.push(3000);
      if (!late) expectShown(3000);
    }

    if (row.refetch === "fails") reads.status = 500;
    const afterFirst = row.first === "succeeds" ? 2000 : 1000;
    await act(async () => saves[0]?.answer(statusOf(row.first)));
    await settle();
    await act(async () => lateRead.resolve(null));
    await settle();
    if (row.second === "is not made") chosen.push(afterFirst);
    else {
      expectShown(3000);
      expect(saves).toHaveLength(2);
      await act(async () => saves[1]?.answer(statusOf(row.second as Outcome)));
      await settle();
      chosen.push(row.second === "succeeds" ? 3000 : afterFirst);
    }

    const last = chosen.at(-1) ?? 0;
    expect(saved.shippingFee).toBe(last);
    expectShown(last);
    const changes = chosen.filter((cents, index) => cents !== chosen[index - 1]).map(dollars);
    // A place opened late starts partway through, but never goes back.
    for (const { shown } of places) expect(shown).toEqual(changes.slice(-shown.length));
  },
);

test.each([
  ["succeeds", 2000],
  ["fails", 1000],
] as const)(
  "a list filtered while a fee saves shows the right fee before the new list answers, when the save %s",
  async (outcome, cents) => {
    const { saves, reads } = fakeServer();
    const table = await openTable(WHOLE_LIST);
    await table.loaded();
    table.setFee(2000);
    await settle();

    const newList = Promise.withResolvers<null>();
    reads.held = newList.promise;
    await table.goTo(FILTERED_LIST);
    await settle();
    await act(async () => saves[0]?.answer(statusOf(outcome)));
    await settle();
    expect(table.fee()).toBe(dollars(cents));
    expect(table.container.textContent).toContain(dollars(5000 + cents));
    fireEvent.click(within(table.container).getByRole("button", { name: "Edit order" }));
    const shipping = await screen.findByLabelText<HTMLInputElement>("Shipping");
    expect(shipping.value).toBe(dollars(cents));

    await act(async () => newList.resolve(null));
    await settle();
    expect(table.shown).toEqual(
      outcome === "succeeds" ? ["$10.00", "$20.00"] : ["$10.00", "$20.00", "$10.00"],
    );
  },
);

test("the Total's popover and the Edit Order sheet open on the fee being saved, and can set it back", async () => {
  const { saves } = fakeServer();
  const table = await openTable(FILTERED_LIST);
  await table.loaded();
  table.setFee(2000);

  fireEvent.click(within(table.container).getByRole("button", { name: "$70.00" }));
  const shipping = await screen.findByLabelText<HTMLInputElement>("Shipping");
  expect(shipping.value).toBe("$20.00");
  fireEvent.change(shipping, { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("Taxes"), { target: { value: "5" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
  expect(table.container.textContent).toContain("$65.00");

  fireEvent.click(within(table.container).getByRole("button", { name: "Edit order" }));
  const taxes = await screen.findByLabelText<HTMLInputElement>("Taxes");
  expect(taxes.value).toBe("$5.00");
  expect(screen.getByLabelText<HTMLInputElement>("Shipping").value).toBe("$10.00");

  await act(async () => saves[0]?.answer(200));
  await waitFor(() => expect(saves).toHaveLength(2));
  await act(async () => saves[1]?.answer(200));
  await settle();
  expect(saves.map(({ sent }) => sent)).toEqual([
    { shippingFee: 2000 },
    { shippingFee: 1000, taxes: 500 },
  ]);
  expect(table.container.textContent).toContain("$65.00");
});

test("a Paid click shows everywhere at once, and a second click undoes it", async () => {
  const { saved, saves } = fakeServer();
  const table = await openTable(FILTERED_LIST);
  const page = await openPage();
  await table.loaded();
  await page.loaded();
  const inTable = within(table.container).getByRole("checkbox", { name: "Alpha paid" });
  const onPage = within(page.container).getByRole("checkbox", { name: "Paid" });
  const expectPaid = (paid: boolean) => {
    for (const box of [inTable, onPage]) {
      expect(box.getAttribute("aria-checked")).toBe(String(paid));
    }
  };

  fireEvent.click(inTable);
  expectPaid(true);
  fireEvent.click(onPage);
  expectPaid(false);
  await waitFor(() => expect(saves).toHaveLength(1));
  await act(async () => saves[0]?.answer(200));
  await waitFor(() => expect(saves).toHaveLength(2));
  expectPaid(false);
  await act(async () => saves[1]?.answer(200));
  await settle();
  expectPaid(false);
  expect(saves.map(({ sent }) => sent)).toEqual([{ paid: true }, { paid: false }]);
  expect(saved.paid).toBe(false);
});
