import { afterEach, beforeEach, expect, test } from "bun:test";
import { act, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import type { Order } from "@myakiba/contracts/orders/types";
import { renderAppRoute, stubFetch } from "./app-route";
import { ORDER_PAGES } from "./arranged-pages";
import { elapse, runOnFakeTime } from "./fake-time";
import { order as baseOrder } from "./order";
import { answerOrderItems, answerOrders, readsOrderItems } from "./orders-list";

let queryClient = new QueryClient();

export function startOrderEdits() {
  runOnFakeTime();
  afterEach(() => {
    queryClient.clear();
    localStorage.clear();
  });
  beforeEach(() => {
    localStorage.setItem("orders:viewMode", JSON.stringify("table"));
    localStorage.setItem("orders:columnVisibility", JSON.stringify({ shippingFee: true }));
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
}

export const settle = () => elapse(10);
export const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export function fakeServer() {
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

async function open(url: string, feeLabel: string) {
  const { container, goTo } = await renderAppRoute(url, ORDER_PAGES, queryClient);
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
    shown,
    loaded: async () => {
      await waitFor(() => expect(feeTrigger()).toBeTruthy());
      record();
    },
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

export const WHOLE_LIST = "/orders";
export const FILTERED_LIST = '/orders?shop=["AmiAmi"]&sort=total';
export const openTable = (url: string) => open(url, "Shipping fee");
export const openPage = () => open("/orders_/od-alpha", "Shipping");

const OTHER_PLACES = {
  "the Order's page, already open": { opens: openPage, late: false },
  "the Order's page, opened while the first edit saves": { opens: openPage, late: true },
  "another filtered list, opened while the first edit saves": {
    opens: () => openTable("/orders?sort=shop"),
    late: true,
  },
} as const;

export type Outcome = "succeeds" | "fails";
export type Case = {
  readonly list: "whole" | "filtered";
  readonly other: keyof typeof OTHER_PLACES;
  readonly first: Outcome;
  readonly second: Outcome | "is not made";
  readonly refetch: Outcome;
};

const OUTCOMES = ["succeeds", "fails"] as const;
const casesOf = (list: Case["list"]) =>
  (Object.keys(OTHER_PLACES) as Case["other"][]).flatMap((other) =>
    OUTCOMES.flatMap((first) =>
      ([...OUTCOMES, "is not made"] as const).flatMap((second) =>
        OUTCOMES.flatMap((refetch): Case[] =>
          OTHER_PLACES[other].late && refetch === "fails"
            ? []
            : [{ list, other, first, second, refetch }],
        ),
      ),
    ),
  );

export const statusOf = (outcome: Outcome) => (outcome === "succeeds" ? 200 : 500);

export function testEdits(list: Case["list"]) {
  test.each(casesOf(list))(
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
      for (const { shown } of places) expect(shown).toEqual(changes.slice(-shown.length));
    },
  );
}
