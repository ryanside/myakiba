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
import { useState } from "react";
import type { RouterAppContext } from "@/routes/__root";
import { buildId } from "@/lib/build-id";
import { createSessionSource } from "@/lib/session";
import type { Session } from "@/lib/session";
import { stubFetch } from "../../../test/app-route";
import { signedInSession } from "../../../test/session";
import { PassingTurnstile } from "../../../test/turnstile";

await mock.module("@marsidev/react-turnstile", () => ({ Turnstile: PassingTurnstile }));
await mock.module("@/lib/auth-redirect-url", () => ({
  getAuthRedirectUrl: (path: string) => `http://localhost:3001${path}`,
}));
// The changelog collects its entries with Vite's import.meta.glob, which bun cannot run.
await mock.module("@/lib/changelog", () => ({
  changelogEntries: [],
  formatChangelogDate: (value: string) => value,
  loadChangelogEntry: () => null,
}));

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
let cookie: Session = sessionOf("alice");
/** Every write the server did, with the account it did it to. */
let done: string[] = [];
let refused = 0;
let hasGoogle = false;
let held: {
  readonly path: string;
  readonly method?: string;
  readonly until: Promise<unknown>;
} | null = null;
/** The account each request names, in the order they were sent. */
let named: string[] = [];

const signInMethod = (providerId: string) => ({
  id: providerId,
  providerId,
  accountId: providerId,
  userId: "",
  scopes: [],
  createdAt: new Date(),
  updatedAt: new Date(),
});

/** Does as the server does: it acts as the cookie's account, unless the request names another. */
async function answer(request: Request): Promise<Response> {
  const { pathname, searchParams } = new URL(request.url);
  if (pathname === "/api/auth/get-session") {
    const session = cookie;
    if (held?.path === pathname) await held.until;
    return Response.json(session);
  }
  if (pathname === "/api/version") return Response.json({ buildId: buildId() });
  const account = cookie?.user.id;
  const shown = searchParams.get("account");
  named.push(`${pathname} ${shown}`);
  if (account === undefined) return new Response("Unauthorized", { status: 401 });
  if (shown !== null && shown !== account) {
    refused += 1;
    return pathname.startsWith("/api/auth/")
      ? Response.json({ message: "Another account" }, { status: 412 })
      : new Response("Another account", { status: 412 });
  }
  if (request.method !== "GET") done.push(`${request.method} ${pathname} as ${account}`);
  if (held?.path === pathname && (held.method ?? request.method) === request.method)
    await held.until;
  if (pathname === "/api/settings/account-type")
    return Response.json({ hasCredentialAccount: true });
  if (pathname === "/api/auth/list-accounts")
    return Response.json(["credential", ...(hasGoogle ? ["google"] : [])].map(signInMethod));
  if (pathname === "/api/lists" && request.method === "GET")
    return Response.json({ items: [{ id: account, title: `List of ${account}` }], totalCount: 1 });
  return Response.json({ items: [], totalCount: 0 });
}
stubFetch(answer);

const { Route: appRoute } = await import("@/routes/(app)/route");
const { authClient, forAccount } = await import("@/lib/auth-client");
const { SessionWatch } = await import("./session-watch");
const { Captcha } = await import("./captcha");
const { DeleteAccount } = await import("@/components/settings/delete-account");
const { Route: settingsRoute } = await import("@/routes/(app)/settings");
const { toast, Toaster } = await import("@/components/ui/toast");
const { defineCommand, useResourceMutation, useRootedInfiniteRead } = await import("@/data/client");
const { createListCommand, lists } = await import("@/data/resources/lists");
const { setOrderPaidCommand } = await import("@/data/resources/orders");
const { settings } = await import("@/data/resources/settings");
const { purgeTrashCommand } = await import("@/data/resources/trash");
const { inUploadSlot } = await import("@/data/upload-slots");
const { useResendVerification } = await import("@/hooks/use-resend-verification");
const { app } = await import("@/lib/treaty-client");

afterEach(() => {
  act(() => toast.close());
  cookie = sessionOf("alice");
  done = [];
  refused = 0;
  held = null;
  named = [];
  hasGoogle = false;
  step = Promise.resolve(null);
  patches = 0;
  wentOn = 0;
});

const appRouteApi = getRouteApi("/(app)");

/** Runs before a write goes out, as a patch of the cache does, and before a handler's second write. */
let step: Promise<unknown> = Promise.resolve(null);
let patches = 0;
/** How often a handler went on as if its write had saved. */
let wentOn = 0;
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

/** Opened by a click, so it can mount after its page's account is gone. */
function LateForm() {
  const [isOpen, setIsOpen] = useState(false);
  return isOpen ? (
    <CreateList />
  ) : (
    <button type="button" onClick={() => setIsOpen(true)}>
      Open form
    </button>
  );
}

function Resend({ label }: { readonly label: string }) {
  const { resend, captcha } = useResendVerification("alice@example.com", "/add");
  return (
    <>
      <Captcha captcha={captcha} />
      <button type="button" onClick={resend}>
        {label}
      </button>
    </>
  );
}

function CreateList() {
  const create = useResourceMutation(createListCommand);
  return (
    <button type="button" onClick={() => create.run({ title: "Late", description: "" })}>
      Create
    </button>
  );
}

function Page() {
  const { user } = appRouteApi.useRouteContext().session;
  const { data, refetch } = useRootedInfiniteRead(lists.overview);
  const purge = useResourceMutation(purgeTrashCommand);
  const create = useResourceMutation(createListCommand);
  const paid = useResourceMutation(setOrderPaidCommand);
  const changePassword = useResourceMutation(settings.changePassword);
  const rename = useResourceMutation(settings.updateUser);
  const patched = useResourceMutation(patchedCommand);
  const createThenGoOn = async () => {
    const created = await create.run({ title: "Typed", description: "" });
    if (created.isErr()) return;
    wentOn += 1;
  };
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
      <button
        type="button"
        onClick={() => rename.run({ changes: { username: "renamed" }, fallback: "" })}
      >
        Rename
      </button>
      <Resend label="Resend" />
      <button type="button" onClick={createThenGoOn}>
        Create and go on
      </button>
      <LateForm />
      <DeleteAccount />
    </>
  );
}

/** Opens the app as Alice, and records any moment her page shows a List of Bob's. */
async function openAsAlice(url: "/lists" | "/settings?section=account" = "/lists") {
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
  const settingsPage = createRoute({
    getParentRoute: () => layout,
    path: "/settings",
    validateSearch: settingsRoute.options.validateSearch,
    component: settingsRoute.options.component,
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createRouter({
    routeTree: root.addChildren([layout.addChildren([page, settingsPage])]),
    history: createMemoryHistory({ initialEntries: [url] }),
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
  if (url === "/lists") {
    await screen.findByText("Page of alice");
    await screen.findByText("List of alice");
  }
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

/** Tells this window who is signed in, at once, as the answer to a check that was already out. */
const hear = (session: Session) => {
  cookie = session;
  const { session: store } = authClient.$store.atoms;
  if (!store) throw new Error("no session store");
  act(() => store.set({ ...store.get(), data: session, error: null, isPending: false }));
};

/** Alice's page stays up after her sign-out for as long as the login page takes to open. */
async function openWhileLoginLoads() {
  const page = await openAsAlice();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Delete Account" })).toMatchObject({
      disabled: false,
    }),
  );
  const invalidate = spyOn(page.router, "invalidate").mockReturnValue(new Promise(() => {}));
  return { ...page, [Symbol.dispose]: () => invalidate.mockRestore() };
}

async function expectAliceLeftAlone({ leaked }: { readonly leaked: () => boolean }) {
  await act(() => Bun.sleep(30));
  expect(done).toEqual([]);
  expect(leaked()).toBe(false);
  expect(document.body.textContent).not.toContain("List of bob");
}

test("a refetch in a page that is being signed out never shows who signed in since", async () => {
  using page = await openWhileLoginLoads();
  hear(null);
  signInAsBobElsewhere();
  press("Refetch");
  await expectAliceLeftAlone(page);
  expect(refused).toBeGreaterThan(0);
});

test("Delete Account in a page that is being signed out does not delete who signed in since", async () => {
  using page = await openWhileLoginLoads();
  press("Delete Account");
  const password = await screen.findByLabelText("Password");
  hear(null);
  signInAsBobElsewhere();
  fireEvent.change(password, { target: { value: "the-same-password" } });
  press("Delete Account Permanently");
  await expectAliceLeftAlone(page);
});

test("a form opened in a page that is being signed out does not write for who signed in since", async () => {
  using page = await openWhileLoginLoads();
  hear(null);
  signInAsBobElsewhere();
  press("Open form");
  press("Create");
  await expectAliceLeftAlone(page);
});

test("Alice's page does not come back with Bob's data when he signs out before his page opens", async () => {
  using page = await openWhileLoginLoads();
  hear(sessionOf("bob"));
  await waitFor(() => expect(screen.queryByText("Page of alice")).toBeNull());
  hear(null);
  signInAsBobElsewhere();
  await expectAliceLeftAlone(page);
  expect(screen.queryByText("Page of alice")).toBeNull();
});

test.each(["Change password", "Rename", "Resend"])(
  "%s pressed just before this window hears of Bob is not sent for him",
  async (name) => {
    const page = await openAsAlice();
    press(name);
    hear(sessionOf("bob"));
    await expectBobUntouched(page);
    expect(named.filter((request) => /^\/api\/auth\/.* (?:bob|null)$/u.test(request))).toEqual([]);
  },
);

test("Delete Account submitted just before this window hears of Bob does not delete him", async () => {
  const page = await openAsAlice();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Delete Account" })).toMatchObject({
      disabled: false,
    }),
  );
  press("Delete Account");
  fireEvent.change(await screen.findByLabelText("Password"), {
    target: { value: "the-same-password" },
  });
  press("Delete Account Permanently");
  hear(sessionOf("bob"));
  await expectBobUntouched(page);
});

test.each([
  ["Connect", false],
  ["Disconnect", true],
])(
  "%s Google pressed just before this window hears of Bob is not sent for him",
  async (name, linked) => {
    hasGoogle = linked;
    await openAsAlice("/settings?section=account");
    const button = await screen.findByRole("button", { name });
    await waitFor(() => expect(button).toMatchObject({ disabled: false }));
    press(name);
    hear(sessionOf("bob"));
    await act(() => Bun.sleep(30));
    expect(done).toEqual([]);
    expect(toasts()).toEqual([]);
  },
);

test("a Better Auth call names the account it was made for, whoever is current when it goes out", async () => {
  hear(sessionOf("bob"));
  const answers = await Promise.all([
    forAccount("alice", (client) => client.deleteUser({ password: "" })),
    forAccount("alice", (client) =>
      client.changePassword({ currentPassword: "", newPassword: "" }),
    ),
    forAccount("alice", (client) => client.updateUser({ image: "" })),
    forAccount("alice", (client) => client.linkSocial({ provider: "google" })),
    forAccount("alice", (client) => client.unlinkAccount({ accountId: "" })),
    forAccount("alice", (client) => client.revokeOtherSessions()),
    forAccount("alice", (client) => client.listSessions()),
  ]);
  expect(answers.map(({ error }) => error?.status)).toEqual(answers.map(() => 412));
  expect(done).toEqual([]);
});

test("a write that saved after Bob signed in does not let its handler go on in his page", async () => {
  const page = await openAsAlice();
  const answered = Promise.withResolvers<null>();
  held = { path: "/api/lists", until: answered.promise };
  press("Create and go on");
  await waitFor(() => expect(done).toEqual(["POST /api/lists as alice"]));
  held = null;
  hear(sessionOf("bob"));
  await screen.findByText("Page of bob");
  await act(async () => answered.resolve(null));
  expect(done.splice(0)).toEqual(["POST /api/lists as alice"]);
  await expectBobUntouched(page);
  expect(wentOn).toBe(0);
});

test("a write whose refetch was still out when Bob signed in does not let its handler go on in his page", async () => {
  const page = await openAsAlice();
  const answered = Promise.withResolvers<null>();
  held = { path: "/api/lists", method: "GET", until: answered.promise };
  named = [];
  press("Create and go on");
  // The write, then its refetch.
  await waitFor(() => expect(named).toEqual(["/api/lists alice", "/api/lists alice"]));
  held = null;
  hear(sessionOf("bob"));
  await screen.findByText("Page of bob");
  await act(async () => answered.resolve(null));
  expect(done.splice(0)).toEqual(["POST /api/lists as alice"]);
  await expectBobUntouched(page);
  expect(wentOn).toBe(0);
});

test("a refusal is not settled by a session check that began before Bob signed in", async () => {
  const page = await openAsAlice();
  const check = Promise.withResolvers<null>();
  held = { path: "/api/auth/get-session", until: check.promise };
  window.dispatchEvent(new Event("focus"));
  await act(() => Bun.sleep(30));
  signInAsBobElsewhere();
  press("Refetch");
  await waitFor(() => expect(refused).toBe(1));
  held = null;
  await act(async () => check.resolve(null));
  await expectBobUntouched(page);
});

test("after a sign-out, a request about no signed-in account is not refused", async () => {
  await openAsAlice();
  hear(null);
  signInAsBobElsewhere();
  named = [];
  render(<Resend label="Resend from login" />);
  press("Resend from login");
  const answers = await Promise.all([
    authClient.requestPasswordReset({ email: "alice@example.com" }),
    authClient.resetPassword({ newPassword: "", token: "" }),
    authClient.isUsernameAvailable({ username: "alice" }),
  ]);
  await act(() => Bun.sleep(30));
  expect(answers.map(({ error }) => error)).toEqual([null, null, null]);
  expect(named.toSorted()).toEqual([
    "/api/auth/is-username-available null",
    "/api/auth/request-password-reset null",
    "/api/auth/reset-password null",
    "/api/auth/send-verification-email null",
  ]);
});
