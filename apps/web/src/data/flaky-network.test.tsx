import { inOlderSafari, nextRequests, seconds } from "../../test/flaky-network";
import type { Fate } from "../../test/flaky-network";
import { afterEach, expect, test } from "bun:test";
import { cleanup, render, renderHook } from "@testing-library/react";
import { onlineManager, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { createQueryClient, preload, runWrite, useRead } from "./client";
import { calendar } from "./resources/calendar";
import { lists, orderListTargets } from "./resources/lists";
import { setOrderPaidCommand } from "./resources/orders";
import { useResetServerData } from "./resources/session";

const JUNE = { month: 6, year: 2026 };
const costs = (total: number) => Response.json({ total });
const refusal = (status: number) => new Response(null, { status });

let queryClient = createQueryClient();
afterEach(async () => {
  cleanup();
  onlineManager.setOnline(true);
  queryClient.clear();
  queryClient = createQueryClient();
  // What the test left open ends here, not in the next test.
  await seconds(40);
});

const inApp = ({ children }: { readonly children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

const shows = ({ data, error }: { readonly data: unknown; readonly error: Error | null }) => {
  if (data !== undefined) return JSON.stringify(data);
  return error ? error.message : "Loading";
};

const costsPage = {
  load: () => preload(queryClient, calendar.money, JUNE),
  Screen: () => shows(useRead(calendar.money, JUNE)),
};

/** react-query asks this one again by itself, but only for a screen. */
const listPage = {
  load: () => preload(queryClient, lists.detail, "li-1"),
  Screen: () => shows(useRead(lists.detail, "li-1")),
};

const PAGES = { "a month's costs": costsPage, "a List": listPage } as const;
type Page = (typeof PAGES)[keyof typeof PAGES];

const showScreen = ({ Screen }: Page) => render(<Screen />, { wrapper: inApp });

/** How a page's read starts. A route's loader starts it, and its answer comes before or after the screen shows. */
const OPEN = {
  "a link": async (page: Page) => {
    void page.load();
    showScreen(page);
  },
  "a hover that ended": async (page: Page) => {
    void page.load();
    await seconds(40);
    showScreen(page);
  },
  "its screen alone": async (page: Page) => {
    showScreen(page);
  },
} as const;

async function openPage(...fates: readonly [Fate, ...Fate[]]) {
  const requests = nextRequests(...fates);
  await OPEN["a link"](costsPage);
  await seconds(0);
  return requests;
}

const shown = () => document.body.textContent;

test.each<[string, Fate]>([
  ["is cut part way", "cut"],
  ["loses its connection", "lost"],
  ["gets a proxy's 502", refusal(502)],
  ["gets a proxy's 524", refusal(524)],
])("a page whose read %s once shows its data a second later", async (_name, fate) => {
  const requests = await openPage(fate, costs(4200));
  expect(shown()).toBe("Loading");
  await seconds(1);
  expect(shown()).toBe('{"total":4200}');
  expect(requests).toHaveLength(2);
});

test("a List's page whose loader loses its connection once shows the List a second later", async () => {
  nextRequests("lost", Response.json({ name: "Shelf" }));
  await OPEN["a link"](listPage);
  await seconds(1);
  expect(shown()).toBe('{"name":"Shelf"}');
});

test.each([
  ["a List", 3],
  ["a month's costs", 2],
] as const)(
  "%s whose loader fails before its screen shows still has the screen's own asks, %i of them after a failure",
  async (page, extraAsks) => {
    const failed = Array.from({ length: extraAsks }, () => refusal(502));
    const requests = nextRequests(refusal(502), ...failed, Response.json({ name: "Shelf" }));
    void PAGES[page].load();
    await seconds(0.5);
    showScreen(PAGES[page]);
    await seconds(8);
    expect(shown()).toBe('{"name":"Shelf"}');
    expect(requests).toHaveLength(extraAsks + 2);
  },
);

test.each([500, 429])(
  "a read that main asks again after any failure still recovers from one %i",
  async (status) => {
    const requests = nextRequests(refusal(status), Response.json({ name: "Shelf" }));
    await OPEN["its screen alone"](listPage);
    await seconds(1);
    expect(shown()).toBe('{"name":"Shelf"}');
    expect(requests).toHaveLength(2);
  },
);

const FAILURES = {
  lost: "lost",
  cut: "cut",
  silent: "silent",
  "502": refusal(502),
  "500": refusal(500),
  "429": refusal(429),
} as const satisfies Record<string, Fate>;

test.each<[keyof typeof PAGES, keyof typeof OPEN, keyof typeof FAILURES, number]>([
  ["a month's costs", "a link", "lost", 3],
  ["a month's costs", "a link", "cut", 3],
  ["a month's costs", "a link", "502", 3],
  ["a month's costs", "a link", "500", 1],
  ["a month's costs", "a link", "429", 1],
  ["a month's costs", "a link", "silent", 1],
  ["a month's costs", "its screen alone", "lost", 3],
  ["a month's costs", "its screen alone", "502", 3],
  ["a month's costs", "its screen alone", "500", 1],
  ["a month's costs", "a hover that ended", "lost", 4],
  ["a month's costs", "a hover that ended", "502", 4],
  ["a month's costs", "a hover that ended", "500", 2],
  ["a List", "a link", "lost", 3],
  ["a List", "a link", "502", 3],
  ["a List", "a link", "500", 1],
  ["a List", "a link", "silent", 1],
  ["a List", "its screen alone", "lost", 4],
  ["a List", "its screen alone", "502", 4],
  ["a List", "its screen alone", "500", 4],
  ["a List", "its screen alone", "429", 4],
  ["a List", "its screen alone", "silent", 4],
  ["a List", "a hover that ended", "lost", 5],
  ["a List", "a hover that ended", "502", 5],
  ["a List", "a hover that ended", "500", 5],
])(
  "%s opened by %s, whose every answer is %s, sends %i in all",
  async (page, how, failure, count) => {
    const requests = nextRequests(FAILURES[failure]);
    await OPEN[how](PAGES[page]);
    await seconds(140);
    expect(shown()).not.toBe("Loading");
    expect(requests).toHaveLength(count);
  },
);

test("a read that fails for good shows the same error as before, within 3 seconds", async () => {
  await openPage("lost");
  expect(shown()).toBe("Loading");
  await seconds(3);
  expect(shown()).toBe("Failed to get the month's costs");
});

test.each([400, 401, 404, 409, 422, 429, 500])(
  "a %i is the server's answer, so it shows at once",
  async (status) => {
    await openPage(refusal(status));
    expect(shown()).toBe("Failed to get the month's costs");
  },
);

test.each([12, 20, 28])(
  "an answer the server needs %i seconds for shows then, after one request",
  async (starts) => {
    const requests = await openPage({ starts, gives: costs(4200) });
    await seconds(starts - 0.5);
    expect(shown()).toBe("Loading");
    await seconds(0.5);
    expect(shown()).toBe('{"total":4200}');
    expect(requests).toHaveLength(1);
  },
);

test.each([
  ["a List", 2],
  ["a month's costs", 2],
  ["a List", 10],
  ["a month's costs", 10],
] as const)(
  "%s whose 504 takes %i seconds to arrive shows its error then, after one request",
  async (page, starts) => {
    const requests = nextRequests({ starts, gives: refusal(504) });
    await OPEN["a link"](PAGES[page]);
    await seconds(starts - 0.5);
    expect(shown()).toBe("Loading");
    await seconds(0.5);
    expect(shown()).toStartWith("Failed to get");
    await seconds(60);
    expect(requests).toHaveLength(1);
  },
);

test("a 502 that takes most of a second to arrive is asked again", async () => {
  await openPage({ starts: 0.9, gives: refusal(502) }, costs(4200));
  await seconds(1.9);
  expect(shown()).toBe('{"total":4200}');
});

test.each(["silent", "stopped"] as const)(
  "a read whose answer is %s shows its error after 30 seconds",
  async (fate) => {
    await openPage(fate);
    await seconds(29);
    expect(shown()).toBe("Loading");
    await seconds(1);
    expect(shown()).toBe("Failed to get the month's costs");
  },
);

test("a read is asked again in an older Safari too", async () => {
  using _safari = inOlderSafari();
  await openPage("lost", costs(4200));
  await seconds(1);
  expect(shown()).toBe('{"total":4200}');
});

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

test("a read waiting to be asked again when the browser goes offline is asked again once it is back online", async () => {
  const requests = await openPage("lost", costs(4200));
  onlineManager.setOnline(false);
  await seconds(20);
  expect(requests).toHaveLength(1);
  onlineManager.setOnline(true);
  await seconds(0);
  expect(shown()).toBe('{"total":4200}');
});

test("a read that fails once the browser is offline shows its error at once, and loads when it is back online", async () => {
  const requests = await openPage({ starts: 0.5, gives: refusal(502) }, costs(4200));
  onlineManager.setOnline(false);
  await seconds(0.5);
  expect(shown()).toBe("Failed to get the month's costs");
  onlineManager.setOnline(true);
  await seconds(0);
  expect(shown()).toBe('{"total":4200}');
  expect(requests).toHaveLength(2);
});

test("the Lists line's POST is sent once, by its loader and with its screen", async () => {
  const requests = nextRequests("lost");
  const targets = orderListTargets("od-1");
  void preload(queryClient, lists.holding, targets);
  renderHook(() => useRead(lists.holding, targets), { wrapper: inApp });
  await seconds(60);
  expect(requests).toEqual([expect.stringMatching(/^POST /u)]);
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
