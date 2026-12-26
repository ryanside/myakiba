import { afterEach, beforeEach, expect, test } from "bun:test";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router";
import { createSessionSource } from "@/lib/session";
import type { SessionCheck } from "@/lib/session";
import { answerAuth, resetAuthAnswers } from "../../../test/better-auth";
import type { AuthRequest } from "../../../test/better-auth";
import { signedInSession } from "../../../test/session";

const { authClient } = await import("@/lib/auth-client");
const { SessionWatch } = await import("./session-watch");

let signedIn = true;
let checks: readonly AuthRequest[] = [];
let settled: SessionCheck | null = null;
/** Keeps the answer of the checks sent while it is set, each with who was signed in when it was sent. */
let hold: Promise<unknown> | null = null;

beforeEach(async () => {
  signedIn = true;
  hold = null;
  const answer = async () => {
    const session = signedIn ? signedInSession() : null;
    if (hold) await hold;
    return Response.json(session);
  };
  answerAuth(answer);
  const auth = renderHook(() => authClient.useSession());
  await act(() => auth.result.current.refetch());
  auth.unmount();
  checks = answerAuth(answer);
  const sessions = createSessionSource();
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionWatch
        router={router}
        sessions={{
          read: sessions.read,
          settle: (check) => {
            settled = check;
          },
        }}
      />
    </QueryClientProvider>,
  );
  expect(settled?.session).toBeTruthy();
});

afterEach(() => {
  settled = null;
  show("visible");
  resetAuthAnswers();
});

function show(state: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
}
const focus = () => window.dispatchEvent(new Event("focus"));
const turn = (state: DocumentVisibilityState) => {
  show(state);
  document.dispatchEvent(new Event("visibilitychange"));
};
const later = (ms: number) => act(() => Bun.sleep(ms));

test("a window that gets focus finds that its account signed out on another address", async () => {
  signedIn = false;
  focus();
  await waitFor(() => expect(settled?.session).toBeNull());
  expect(checks).toHaveLength(1);
});

test.each([
  ["shows first and then gets focus", [() => turn("visible"), focus]],
  ["gets focus first and then shows", [focus, () => turn("visible")]],
])("a tab that %s has its session checked once", async (_order, events) => {
  turn("hidden");
  for (const event of events) event();
  await later(1100);
  expect(checks).toHaveLength(1);
});

test("a person who switches windows quickly has the session checked once a second, the last switch included", async () => {
  const start = Date.now();
  for (let switches = 0; switches < 5; switches += 1) {
    focus();
    await later(300);
  }
  signedIn = false;
  await waitFor(() => expect(settled?.session).toBeNull(), { timeout: 1500 });
  expect(checks.length).toBeLessThanOrEqual(1 + Math.ceil((Date.now() - start) / 1000));
});

test("a signed-out page is checked when its tab shows again, not when a captcha gives the focus back", async () => {
  signedIn = false;
  focus();
  await waitFor(() => expect(settled?.session).toBeNull());
  await later(1100);
  focus();
  await later(50);
  expect(checks).toHaveLength(1);

  turn("hidden");
  turn("visible");
  await later(50);
  expect(checks).toHaveLength(2);
});

test("a return while a check is still out has the session checked once more after it", async () => {
  const slow = Promise.withResolvers<null>();
  hold = slow.promise;
  focus();
  await later(50);
  signedIn = false;
  for (let returns = 0; returns < 3; returns += 1) {
    focus();
    await later(1050);
  }
  expect(checks).toHaveLength(1);
  hold = null;
  await act(async () => slow.resolve(null));
  await waitFor(() => expect(settled?.session).toBeNull());
  await later(1100);
  expect(checks).toHaveLength(2);
});
