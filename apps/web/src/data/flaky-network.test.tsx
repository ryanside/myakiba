import { forgetCombinedSignals, nextRequests, seconds } from "../../test/flaky-network";
import type { Fate } from "../../test/flaky-network";
import { afterEach, expect, test } from "bun:test";
import { cleanup, render, renderHook } from "@testing-library/react";
import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createQueryClient, preload, runWrite, useRead, useReads } from "./client";
import { calendar } from "./resources/calendar";
import { orders, setOrderPaidCommand } from "./resources/orders";
import { useResetServerData } from "./resources/session";

const JUNE = { month: 6, year: 2026 };
const costs = (total: number) => Response.json({ total });

let queryClient = createQueryClient();
afterEach(() => {
  cleanup();
  onlineManager.setOnline(true);
  queryClient.clear();
  queryClient = createQueryClient();
});

const inApp = ({ children }: { readonly children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

function Costs() {
  const { data, error } = useRead(calendar.money, JUNE);
  if (data) return JSON.stringify(data);
  return error ? error.message : "Loading";
}

/** Opens a page the way a route does: its loader starts the read, and then its screen shows it. */
async function openPage(...fates: readonly [Fate, ...Fate[]]) {
  const requests = nextRequests(...fates);
  void preload(queryClient, calendar.money, JUNE);
  render(<Costs />, { wrapper: inApp });
  await seconds(0);
  return requests;
}

const shown = () => document.body.textContent;

test.each<[string, Fate]>([
  ["is cut part way", "cut"],
  ["loses its connection", "lost"],
  ["gets a proxy's 502", new Response("Bad gateway", { status: 502 })],
])("a page whose read %s once shows its data a second later", async (_name, fate) => {
  const requests = await openPage(fate, costs(4200));
  expect(shown()).toBe("Loading");
  await seconds(1);
  expect(shown()).toBe('{"total":4200}');
  expect(requests).toHaveLength(2);
});

test("a read whose answer does not start in 10 seconds is asked once more, and that one may take longer", async () => {
  const requests = await openPage("silent", "silent", costs(4200));
  await seconds(9);
  expect(requests).toHaveLength(1);
  await seconds(2);
  expect(requests).toHaveLength(2);
  await seconds(18);
  expect(shown()).toBe("Loading");
  await seconds(3);
  expect(shown()).toBe("Failed to get the month's costs");
  expect(requests).toHaveLength(2);
});

test("a late read is asked once more in WebKit too", async () => {
  using _webkit = forgetCombinedSignals();
  await openPage("silent", costs(4200));
  await seconds(11);
  expect(shown()).toBe('{"total":4200}');
});

test("a read whose answer stops part way shows its error after 30 seconds, in WebKit too", async () => {
  using _webkit = forgetCombinedSignals();
  await openPage("stopped");
  await seconds(29);
  expect(shown()).toBe("Loading");
  await seconds(2);
  expect(shown()).toBe("Failed to get the month's costs");
});

test("a read cancelled after its answer was late takes nothing from the next read of the same data", async () => {
  await openPage("silent");
  await seconds(10);
  await queryClient.cancelQueries();
  nextRequests("silent", costs(4200));
  void queryClient.refetchQueries();
  await seconds(12);
  expect(shown()).toBe('{"total":4200}');
});

test("a late read whose second ask gets a proxy's 522 shows its error then, and is not asked again", async () => {
  const requests = await openPage("silent", new Response(null, { status: 522 }));
  await seconds(11);
  expect(shown()).toBe("Failed to get the month's costs");
  await seconds(60);
  expect(requests).toHaveLength(2);
});

test("a read that fails for good shows the same error as before, within 3 seconds and after 2 more asks", async () => {
  const requests = await openPage("lost");
  expect(shown()).toBe("Loading");
  await seconds(3);
  expect(shown()).toBe("Failed to get the month's costs");
  await seconds(60);
  expect(requests).toHaveLength(3);
});

test.each([400, 401, 404, 409, 422, 429, 500])(
  "a %i is the server's answer, so it shows at once and is not asked again",
  async (status) => {
    const requests = await openPage(new Response(null, { status }));
    expect(shown()).toBe("Failed to get the month's costs");
    await seconds(60);
    expect(requests.filter((request) => request.includes("/calendar/"))).toHaveLength(1);
  },
);

test("a refetch that fails for good keeps the page's data on screen", async () => {
  await openPage(costs(4200), "lost");
  void queryClient.invalidateQueries();
  await seconds(4);
  expect(shown()).toBe('{"total":4200}');
});

test("a cancelled read is not asked again", async () => {
  const requests = await openPage("lost");
  await queryClient.cancelQueries();
  await seconds(60);
  expect(requests).toHaveLength(1);
});

test("a read waiting to be asked again ends when another account signs in, and the page reads that account's data once", async () => {
  const requests = await openPage("lost", costs(77));
  const reset = renderHook(useResetServerData, { wrapper: inApp });
  void reset.result.current();
  await seconds(60);
  expect(shown()).toBe('{"total":77}');
  expect(requests).toHaveLength(2);
});

test("the second ask of a late read shows nothing once another account has signed in", async () => {
  await openPage("silent");
  await seconds(10);
  const requests = nextRequests(costs(77), costs(4200));
  const reset = renderHook(useResetServerData, { wrapper: inApp });
  void reset.result.current();
  await seconds(60);
  expect(requests).toHaveLength(2);
  expect(shown()).toBe('{"total":77}');
});

test("a read that fails while the browser is offline is asked again once it is back online", async () => {
  const requests = await openPage("lost", costs(4200));
  onlineManager.setOnline(false);
  await seconds(20);
  expect(requests).toHaveLength(1);
  onlineManager.setOnline(true);
  await seconds(0);
  expect(shown()).toBe('{"total":4200}');
});

test("table rows that were lost together are asked for again in one request", async () => {
  const requests = nextRequests("lost", Response.json([]));
  const ids = Array.from({ length: 50 }, (_row, index) => `od-${index}`);
  renderHook(() => useReads(orders.row, ids), { wrapper: inApp });
  await seconds(4);
  expect(requests).toHaveLength(2);
  expect(requests[1]).toBe(requests[0]);
});

test.each(["lost", "cut", "silent"] as const)("an edit that is %s is sent once", async (fate) => {
  const requests = nextRequests(fate);
  const saving = runWrite(queryClient, setOrderPaidCommand, { orderId: "od-1", paid: true });
  await seconds(20);
  expect(requests).toEqual([expect.stringMatching(/^PUT /u)]);
  if (fate === "silent") return;
  const saved = await saving;
  expect(saved.isErr()).toBe(true);
});
