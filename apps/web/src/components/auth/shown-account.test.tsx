import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  getRouteApi,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { Result } from "better-result";
import type { RouterAppContext } from "@/routes/__root";
import { buildId } from "@/lib/build-id";
import { createSessionSource } from "@/lib/session";
import type { Session } from "@/lib/session";
import { stubFetch } from "../../../test/app-route";
import { signedInSession } from "../../../test/session";

await mock.module("@/lib/page-background", () => ({
  downloadPageBackground: () => {},
  preparePageBackground: () => {},
  getPageBackground: () => {},
}));

const sessionOf = (id: string) =>
  signedInSession({
    session: { id: `session-${id}`, userId: id },
    user: { id, username: id, name: id },
  });

/** Who the shared cookie signs in. Another window changes it, and this one hears nothing. */
let cookie: NonNullable<Session> = sessionOf("alice");
/** Every write the server did, with the account it did it to. */
let done: string[] = [];
let refused = 0;
let held: { readonly path: string; readonly until: Promise<unknown> } | null = null;

/** Does as the server does: it acts as the cookie's account, unless the request names another. */
async function answer(request: Request): Promise<Response> {
  const { pathname, searchParams } = new URL(request.url);
  if (pathname === "/api/auth/get-session") return Response.json(cookie);
  if (pathname === "/api/version") return Response.json({ buildId: buildId() });
  const account = cookie.user.id;
  const shown = searchParams.get("account");
  if (shown !== null && shown !== account) {
    refused += 1;
    return pathname.startsWith("/api/auth/")
      ? Response.json({ message: "Another account" }, { status: 412 })
      : new Response("Another account", { status: 412 });
  }
  if (request.method !== "GET") done.push(`${request.method} ${pathname} as ${account}`);
  if (held?.path === pathname) await held.until;
  if (pathname === "/api/settings/account-type")
    return Response.json({ hasCredentialAccount: true });
  if (pathname === "/api/lists" && request.method === "GET")
    return Response.json({ items: [{ id: account, title: `List of ${account}` }], totalCount: 1 });
  return Response.json({ items: [], totalCount: 0 });
}
stubFetch(answer);

const { Route: appRoute } = await import("@/routes/(app)/route");
const { authClient } = await import("@/lib/auth-client");
const { SessionWatch } = await import("./session-watch");
const { DeleteAccount } = await import("@/components/settings/delete-account");
const { toast, Toaster } = await import("@/components/ui/toast");
const { defineCommand, useResourceMutation, useRootedInfiniteRead } = await import("@/data/client");
const { createListCommand, lists } = await import("@/data/resources/lists");
const { setOrderPaidCommand } = await import("@/data/resources/orders");
const { settings } = await import("@/data/resources/settings");
const { purgeTrashCommand } = await import("@/data/resources/trash");
const { inUploadSlot } = await import("@/data/upload-slots");
const { app } = await import("@/lib/treaty-client");

afterEach(() => {
  act(() => toast.close());
  cookie = sessionOf("alice");
  done = [];
  refused = 0;
  held = null;
  step = Promise.resolve(null);
  patches = 0;
});

const appRouteApi = getRouteApi("/(app)");

/** Runs before a write goes out, as a patch of the cache does, and before a handler's second write. */
let step: Promise<unknown> = Promise.resolve(null);
let patches = 0;
const patchedCommand = defineCommand({
  invalidates: "nothing",
  optimistic: async () => {
    patches += 1;
    await step;
    return Result.ok(null);
  },
  persist: async () => {
    await app.api.lists.post({ title: "Typed", description: "" });
    return Result.ok();
  },
});

function Page() {
  const { user } = appRouteApi.useRouteContext().session;
  const { data, refetch } = useRootedInfiniteRead(lists.overview);
  const purge = useResourceMutation(purgeTrashCommand);
  const create = useResourceMutation(createListCommand);
  const paid = useResourceMutation(setOrderPaidCommand);
  const changePassword = useResourceMutation(settings.changePassword);
  const patched = useResourceMutation(patchedCommand);
  const writeLater = async () => {
    await step;
    await patched.run();
  };
  const upload = () => inUploadSlot(async () => app.api.lists.post({ title: "", description: "" }));
  return (
    <>
      <h1>Page of {user.id}</h1>
      <ul>
        {data?.pages
          .flatMap((page) => page.items)
          .map(({ id, title }) => (
            <li key={id}>{title}</li>
          ))}
      </ul>
      <button type="button" onClick={() => refetch()}>
        Refetch
      </button>
      <button type="button" onClick={() => purge.run({ all: true })}>
        Empty Trash
      </button>
      <button type="button" onClick={() => create.run({ title: "Typed", description: "" })}>
        New List
      </button>
      <button type="button" onClick={() => paid.run({ orderId: "od-1", paid: true })}>
        Paid
      </button>
      <button
        type="button"
        onClick={() => changePassword.run({ currentPassword: "old", newPassword: "new" })}
      >
        Change password
      </button>
      <button type="button" onClick={upload}>
        Upload
      </button>
      <button type="button" onClick={() => patched.run()}>
        Patch and write
      </button>
      <button type="button" onClick={writeLater}>
        Write later
      </button>
      <DeleteAccount />
    </>
  );
}

/** Opens the app as Alice, and records any moment her page shows a List of Bob's. */
async function openAsAlice() {
  const auth = renderHook(() => authClient.useSession());
  await act(() => auth.result.current.refetch());
  auth.unmount();
  const sessions = createSessionSource();
  const root = createRootRouteWithContext<RouterAppContext>()({ component: Outlet });
  const layout = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    beforeLoad: appRoute.options.beforeLoad,
    component: appRoute.options.component,
  });
  const page = createRoute({ getParentRoute: () => layout, path: "/lists", component: Page });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createRouter({
    routeTree: root.addChildren([layout.addChildren([page])]),
    history: createMemoryHistory({ initialEntries: ["/lists"] }),
    context: { queryClient, readSession: sessions.read },
    defaultPendingMinMs: 0,
  });
  let leaked = false;
  const observer = new MutationObserver(() => {
    const text = document.body.textContent;
    if (text.includes("Page of alice") && text.includes("List of bob")) leaked = true;
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  render(
    <QueryClientProvider client={queryClient}>
      <Toaster>
        <RouterProvider router={router} />
        <SessionWatch router={router} sessions={sessions} />
      </Toaster>
    </QueryClientProvider>,
  );
  await screen.findByText("Page of alice");
  await screen.findByText("List of alice");
  return { leaked: () => leaked, router };
}

const signInAsBobElsewhere = () => {
  cookie = sessionOf("bob");
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const toasts = () =>
  Array.from(document.querySelectorAll("[data-slot='toast']"), (shown) => shown.textContent);

async function expectBobUntouched({ leaked }: { readonly leaked: () => boolean }) {
  await screen.findByText("Page of bob");
  await screen.findByText("List of bob");
  await act(() => Bun.sleep(30));
  expect(done).toEqual([]);
  expect(toasts()).toEqual([]);
  expect(leaked()).toBe(false);
  expect(screen.queryByText("List of alice")).toBeNull();
}

test.each(["Empty Trash", "New List", "Paid", "Change password", "Upload"])(
  "a first click on %s in Alice's window does nothing to Bob, and the window becomes Bob's",
  async (name) => {
    const page = await openAsAlice();
    signInAsBobElsewhere();
    press(name);
    await expectBobUntouched(page);
  },
);

test("Delete Account in Alice's window does not delete Bob", async () => {
  const page = await openAsAlice();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Delete Account" })).toMatchObject({
      disabled: false,
    }),
  );
  press("Delete Account");
  const password = await screen.findByLabelText("Password");
  signInAsBobElsewhere();
  fireEvent.change(password, { target: { value: "the-same-password" } });
  press("Delete Account Permanently");
  await expectBobUntouched(page);
});

test("a refetch in Alice's window never shows Bob's data on her page", async () => {
  const page = await openAsAlice();
  signInAsBobElsewhere();
  press("Refetch");
  await expectBobUntouched(page);
  expect(refused).toBe(1);
});

test("Order edits that waited behind another are not sent once Bob is signed in", async () => {
  const page = await openAsAlice();
  const first = Promise.withResolvers<null>();
  held = { path: "/api/orders/fill", until: first.promise };
  press("Paid");
  press("Paid");
  press("Paid");
  await waitFor(() => expect(done).toEqual(["PUT /api/orders/fill as alice"]));
  signInAsBobElsewhere();
  await act(async () => {
    first.resolve(null);
    await Bun.sleep(30);
  });
  expect(done.splice(0)).toEqual(["PUT /api/orders/fill as alice"]);
  await expectBobUntouched(page);
});

test("an upload that waited for its turn is not sent for Bob", async () => {
  const page = await openAsAlice();
  const slots = Promise.withResolvers<null>();
  const taken = [inUploadSlot(() => slots.promise), inUploadSlot(() => slots.promise)];
  press("Upload");
  signInAsBobElsewhere();
  press("Refetch");
  await screen.findByText("List of bob");
  await act(async () => {
    slots.resolve(null);
    await Promise.all(taken);
  });
  await expectBobUntouched(page);
});

test("a write still patching the cache when Bob signs in is not sent for him", async () => {
  const page = await openAsAlice();
  const patch = Promise.withResolvers<null>();
  step = patch.promise;
  press("Patch and write");
  signInAsBobElsewhere();
  press("Refetch");
  await screen.findByText("List of bob");
  patch.resolve(null);
  await expectBobUntouched(page);
});

test("a handler of Alice's page that goes on after Bob signs in neither writes nor patches", async () => {
  const page = await openAsAlice();
  const first = Promise.withResolvers<null>();
  step = first.promise;
  press("Write later");
  signInAsBobElsewhere();
  press("Refetch");
  await screen.findByText("List of bob");
  first.resolve(null);
  await expectBobUntouched(page);
  expect({ patches, refused }).toEqual({ patches: 0, refused: 1 });
});

test("Alice's page goes at once, even while the router is slow to open Bob's", async () => {
  const { leaked, router } = await openAsAlice();
  const invalidate = spyOn(router, "invalidate").mockReturnValue(new Promise(() => {}));
  try {
    signInAsBobElsewhere();
    press("Refetch");
    await waitFor(() => expect(screen.queryByText("Page of alice")).toBeNull());
    await act(() => Bun.sleep(30));
    expect(leaked()).toBe(false);
  } finally {
    invalidate.mockRestore();
  }
});
