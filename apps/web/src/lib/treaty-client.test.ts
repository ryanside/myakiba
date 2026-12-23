import { afterAll, expect, spyOn, test } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";
import { signedInSession } from "../../test/session";

let sessionRequests = 0;
let apiRequests = 0;
let signedIn = true;
let sessionStatus = 200;
let held: Promise<null> | null = null;
let apiSignals: (AbortSignal | null | undefined)[] = [];
const session = signedInSession();

const realFetch = globalThis.fetch;
globalThis.fetch = Object.assign(
  async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!url.includes("/api/auth/get-session")) {
      apiRequests++;
      apiSignals.push(init?.signal);
      return new Response("Unauthorized", { status: 401 });
    }
    sessionRequests++;
    if (held) await held;
    if (sessionStatus !== 200)
      return Response.json({ message: "Unavailable" }, { status: sessionStatus });
    return signedIn
      ? Response.json(session)
      : Response.json({ message: "Unauthorized" }, { status: 401 });
  },
  { preconnect: realFetch.preconnect },
);

const { authClient } = await import("@/lib/auth-client");
const { app } = await import("@/lib/treaty-client");

afterAll(() => {
  globalThis.fetch = realFetch;
});

test("a burst of API 401s checks the session once and signs a revoked session out", async () => {
  const authState = renderHook(() => authClient.useSession());
  await waitFor(() => expect(authState.result.current.data?.user.id).toBe(session.user.id));

  signedIn = false;
  sessionRequests = 0;
  const check = Promise.withResolvers<null>();
  held = check.promise;
  const answers = Promise.all([
    app.api.dashboard.get({ query: { sort: "date" } }),
    app.api.dashboard.get({ query: { sort: "date" } }),
    app.api.settings["account-type"].get(),
  ]);
  await waitFor(() => expect(apiRequests).toBe(3));
  await act(async () => {
    await Bun.sleep(0);
    check.resolve(null);
    await answers;
  });

  expect(sessionRequests).toBe(1);
  expect(authState.result.current.data).toBeNull();
  for (const { error } of await answers) expect(error?.status).toBe(401);
});

test("API 401s after a confirmed sign-out send no session checks", async () => {
  signedIn = false;
  held = null;
  const authState = renderHook(() => authClient.useSession());
  await act(() => authState.result.current.refetch());
  expect(authState.result.current).toMatchObject({ data: null, isPending: false });

  sessionRequests = 0;
  for (const _call of [1, 2, 3]) await app.api.dashboard.get({ query: { sort: "date" } });
  expect(sessionRequests).toBe(0);
});

test("an API 401 rechecks a session whose initial check was unavailable", async () => {
  held = null;
  signedIn = true;
  sessionStatus = 503;
  const authState = renderHook(() => authClient.useSession());
  await act(() => authState.result.current.refetch());
  expect(authState.result.current).toMatchObject({
    data: null,
    isPending: false,
    error: { status: 503 },
  });

  sessionStatus = 200;
  sessionRequests = 0;
  await act(() => app.api.dashboard.get({ query: { sort: "date" } }));
  expect(sessionRequests).toBe(1);
  expect(authState.result.current.data?.user.name).toBe("Collector");
});

test("only a read or an edit has a time limit, since a create that seems to fail is sent again", async () => {
  apiSignals = [];
  const orderId = "od-alpha";
  await app.api.dashboard.get({ query: { sort: "date" } });
  await app.api
    .orders({ orderId })
    .put({ order: { title: "Beta" }, cascadeOptions: [] }, { query: { today: "2026-03-10" } });
  await app.api.orders.delete({ orderIds: [orderId] });
  const page = new File(["<html></html>"], "page.html", { type: "text/html" });
  await app.api["mfc-items"].post({ mfcItemId: 1, page });
  expect(apiSignals.map((signal) => signal instanceof AbortSignal)).toEqual([
    true,
    true,
    false,
    false,
  ]);
});

test("a session check that never answers holds an API 401 for 30 seconds, and the next one checks again", async () => {
  held = null;
  signedIn = true;
  const authState = renderHook(() => authClient.useSession());
  await act(() => authState.result.current.refetch());
  const limits: { readonly ms: number; readonly runOut: () => void }[] = [];
  const timeout = spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const limit = new AbortController();
    limits.push({ ms, runOut: () => limit.abort() });
    return limit.signal;
  });
  try {
    held = new Promise(() => {});
    sessionRequests = 0;
    let answered = false;
    const answer = app.api.orders.delete({ orderIds: ["od-alpha"] }).then(({ error }) => {
      answered = true;
      return error?.status;
    });
    await waitFor(() => expect(limits).toHaveLength(1));
    await act(() => Bun.sleep(5));
    expect(answered).toBe(false);

    expect(limits[0]?.ms).toBe(30_000);
    await act(async () => limits[0]?.runOut());
    expect(await answer).toBe(401);

    held = null;
    await act(() => app.api.orders.delete({ orderIds: ["od-alpha"] }));
    expect(sessionRequests).toBe(2);
  } finally {
    timeout.mockRestore();
  }
});
