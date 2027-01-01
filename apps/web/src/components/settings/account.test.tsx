import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { mockViteOnlyChangelog } from "../../../test/changelog";
import { signedInSession } from "../../../test/session";
import { PassingTurnstile } from "../../../test/turnstile";
import { answerFetch } from "../../../test/fetch";
import { settingAnchor } from "./settings-registry";

await mock.module("@marsidev/react-turnstile", () => ({ Turnstile: PassingTurnstile }));

await mock.module("@/lib/auth-redirect-url", () => ({
  getAuthRedirectUrl: (path: string) => `http://localhost:3001${path}`,
}));

await mockViteOnlyChangelog();

const UNREACHABLE = [
  "/send-verification-email",
  "/link-social",
  "/unlink-account",
  "/revoke-session",
  "/revoke-other-sessions",
];

let isGoogleLinked = false;
let areReadsFailing = false;
let areWritesWorking = false;
let isSignInStale = false;
let devicesAnswer: Promise<Response> | undefined;
let unlinkBodies: unknown[] = [];

const account = (providerId: string) => ({
  id: `${providerId}-account`,
  providerId,
  accountId: `${providerId}-id`,
  userId: "collector",
  scopes: [],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

const session = (id: string, userAgent: string) => ({
  id,
  token: `${id}-token`,
  userId: "collector",
  userAgent,
  ipAddress: "",
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

const thisSession = session(
  "this-session",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Firefox/131.0",
);
const otherSession = session(
  "other-session",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari",
);

answerFetch(async (request) => {
  const { pathname } = new URL(request.url);
  if (pathname.endsWith("/unlink-account")) unlinkBodies.push(await request.json());
  if (isSignInStale && pathname.endsWith("/unlink-account")) {
    return Response.json({ code: "SESSION_NOT_FRESH" }, { status: 403 });
  }
  if (UNREACHABLE.some((path) => pathname.endsWith(path))) {
    if (areWritesWorking) {
      if (pathname.endsWith("/unlink-account")) isGoogleLinked = false;
      return Response.json({ status: true });
    }
    throw new TypeError("Failed to fetch");
  }
  if (areReadsFailing) return new Response("Failed", { status: 500 });
  if (pathname.endsWith("/account-type")) return Response.json({ hasCredentialAccount: true });
  if (pathname.endsWith("/list-accounts")) {
    return Response.json(
      isGoogleLinked ? [account("credential"), account("google")] : [account("credential")],
    );
  }
  if (pathname.endsWith("/list-sessions")) {
    if (devicesAnswer) return devicesAnswer;
    return Response.json([thisSession, otherSession]);
  }
  if (pathname.endsWith("/get-session")) return Response.json({ session: thisSession, user });
  if (pathname.endsWith("/change-password")) return Response.json({ token: null, user });
  throw new Error(`Unexpected ${pathname}`);
});

const { Route: SettingsRoute } = await import("@/routes/(app)/settings");
const { toast, Toaster } = await import("@/components/ui/toast");

afterEach(() => {
  isGoogleLinked = false;
  areReadsFailing = false;
  areWritesWorking = false;
  isSignInStale = false;
  devicesAnswer = undefined;
  unlinkBodies = [];
});

const { user } = signedInSession({ user: { id: "collector", emailVerified: false } });

function openAccount({
  emailVerified = false,
  linkError,
  hash = "",
}: {
  readonly emailVerified?: boolean;
  readonly linkError?: string;
  readonly hash?: string;
} = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRootRoute();
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    beforeLoad: () => ({ session: { user: { ...user, emailVerified }, session: thisSession } }),
  });
  const settings = createRoute({
    getParentRoute: () => app,
    path: "settings",
    validateSearch: SettingsRoute.options.validateSearch,
    component: SettingsRoute.options.component,
  });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([settings])]),
    history: createMemoryHistory({
      initialEntries: [
        `/settings?section=account${linkError ? `&error=${linkError}&error_description=The+user+denied+access` : ""}${hash}`,
      ],
    }),
  });
  render(
    <QueryClientProvider client={queryClient}>
      <Toaster>
        <RouterProvider router={router} />
      </Toaster>
    </QueryClientProvider>,
  );
  return { queryClient, router };
}

test.each([
  [
    "Resend verification email",
    "Resend verification email",
    false,
    "Couldn't send verification email",
  ],
  ["Connect", "Connect", false, "Couldn't connect Google"],
  ["Disconnect", "Disconnect", true, "Couldn't disconnect Google"],
  ["Sign out of a device", /^Sign out of /, false, /^Couldn't sign out of /],
  ["Sign out others", "Sign out others", false, "Couldn't sign out of other devices"],
] as const)(
  "%s says it failed and can be tried again when the server is unreachable",
  async (_action, name, googleLinked, title) => {
    isGoogleLinked = googleLinked;
    openAccount();
    const button = await screen.findByRole("button", { name });
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));

    fireEvent.click(button);

    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.getByText("Check your connection and try again")).toBeTruthy();
    await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));
  },
);

test("a verified email shows no status and no resend", async () => {
  openAccount({ emailVerified: true });

  expect(await screen.findByText(user.email)).toBeTruthy();
  expect(screen.queryByText("Verified") === null).toBe(true);
  expect(screen.queryByRole("button", { name: "Resend verification email" }) === null).toBe(true);
});

test("an unverified email says so beside its resend", async () => {
  openAccount({ emailVerified: false });

  expect(await screen.findByText("Not verified")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Resend verification email" }) !== null).toBe(true);
});

test.each([
  ["email_does_not_match", "That Google account uses a different email address."],
  [
    "account_already_linked_to_different_user",
    "That Google account is connected to another myakiba account.",
  ],
  ["unable_to_link_account", "Google wasn't connected. Try again."],
])("a Google link that failed with %s says why", async (linkError, reason) => {
  const { router } = openAccount({ linkError });

  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toBe(reason);
  await waitFor(() => expect(router.state.location.search).toEqual({ section: "account" }));
  expect(screen.getByRole("alert").textContent).toBe(reason);
});

test.each([
  ["TOKEN_EXPIRED", "That link has expired. Send a new email."],
  ["INVALID_TOKEN", "That link doesn't work. Send a new email."],
  ["USER_NOT_FOUND", "That link doesn't work. Send a new email."],
])("a verification link that failed with %s blames the email, not Google", async (code, reason) => {
  openAccount({ linkError: code });

  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toBe(reason);
  expect(screen.queryByText("Couldn’t connect")).toBeNull();
});

test("a bad verification link is no longer mentioned once a new email is sent", async () => {
  areWritesWorking = true;
  openAccount({ linkError: "TOKEN_EXPIRED" });
  await screen.findByRole("alert");

  fireEvent.click(screen.getByRole("button", { name: "Resend verification email" }));

  const title = await screen.findByText("Verification email sent");
  expect(title.closest("[data-slot='toast']")?.textContent).toContain(user.email);
  expect(screen.queryByRole("alert")).toBeNull();
});

test("Disconnect does not bring up a link error that came while Google was connected", async () => {
  isGoogleLinked = true;
  areWritesWorking = true;
  openAccount({ linkError: "state_mismatch" });
  const button = await screen.findByRole("button", { name: "Disconnect" });

  fireEvent.click(button);

  await screen.findByRole("button", { name: "Connect" });
  expect(screen.queryByText("Couldn’t connect")).toBeNull();
});

test("a failed later read keeps the sign-in methods and Delete Account", async () => {
  const { queryClient } = openAccount();
  const disabled = () =>
    ["Change password", "Connect", "Delete Account"].filter((name) =>
      screen.getByRole("button", { name }).hasAttribute("disabled"),
    );
  await waitFor(() => expect(disabled()).toEqual([]));

  areReadsFailing = true;
  await act(async () => {
    await queryClient.refetchQueries();
    await Bun.sleep(20);
  });

  expect(disabled()).toEqual([]);
  expect(screen.queryByText(/^Couldn’t check/)).toBeNull();
});

test("Disconnect unlinks the Google account by its local id", async () => {
  isGoogleLinked = true;
  openAccount();
  const button = await screen.findByRole("button", { name: "Disconnect" });
  await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));

  fireEvent.click(button);

  await waitFor(() => expect(unlinkBodies).toEqual([{ accountId: "google-account" }]));
});

test("Disconnect after an old sign-in says it did nothing, and stays until the person acts", async () => {
  isGoogleLinked = true;
  isSignInStale = true;
  const added = spyOn(toast, "add");
  openAccount();
  const button = await screen.findByRole("button", { name: "Disconnect" });
  await waitFor(() => expect(button.hasAttribute("disabled")).toBe(false));

  fireEvent.click(button);

  await screen.findByText("Google still connected");
  expect(screen.getByRole("button", { name: "Sign in again" })).toBeTruthy();
  expect(added.mock.lastCall?.[0]).toMatchObject({ timeout: 0 });
  added.mockRestore();
});

const deleteAccount = () => screen.queryByRole("button", { name: "Delete Account" });

test("Delete Account waits for the devices above it, and stays while a failed read is tried again", async () => {
  const first = Promise.withResolvers<Response>();
  devicesAnswer = first.promise;
  openAccount();
  await screen.findByText("Not verified");
  expect(deleteAccount()).toBeNull();

  first.resolve(new Response("Failed", { status: 500 }));
  await waitFor(() => expect(deleteAccount()).not.toBeNull());

  const second = Promise.withResolvers<Response>();
  devicesAnswer = second.promise;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await act(async () => await Bun.sleep(20));
  expect(deleteAccount()).not.toBeNull();
  second.resolve(Response.json([thisSession]));
});

test("a link to Delete Account shows it before the devices answer", async () => {
  devicesAnswer = Promise.withResolvers<Response>().promise;
  openAccount({ hash: `#${settingAnchor("delete-account")}` });

  await screen.findByText("Not verified");
  expect(deleteAccount()).not.toBeNull();
});

test("Delete Account still asks for the password", async () => {
  openAccount();
  const pointer = userEvent.setup();
  const trigger = await waitFor(() => {
    const button = screen.getByRole("button", { name: "Delete Account" });
    expect(button.hasAttribute("disabled")).toBe(false);
    return button;
  });
  await pointer.click(trigger);

  const dialog = await screen.findByRole("dialog", { name: "Are you absolutely sure?" });
  expect(dialog.textContent).toContain(
    "This action cannot be undone. This will permanently delete your account and remove all your data from our servers.",
  );
  const submit = screen.getByRole("button", { name: "Delete Account Permanently" });
  expect(submit.hasAttribute("disabled")).toBe(false);
  await pointer.click(submit);
  expect(await screen.findByText("Password must be at least 8 characters")).toBeTruthy();
});

test("Change password reopened right after a change starts idle", async () => {
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  Object.defineProperty(media, "matches", { value: true });
  const matchMedia = spyOn(window, "matchMedia").mockReturnValue(media);
  const getAnimations = spyOn(Element.prototype, "getAnimations").mockReturnValue([]);
  try {
    await changeAndReopen();
  } finally {
    matchMedia.mockRestore();
    getAnimations.mockRestore();
  }
});

async function changeAndReopen() {
  openAccount();
  const pointer = userEvent.setup();
  const trigger = await waitFor(() => {
    const button = screen.getByRole("button", { name: "Change password" });
    expect(button.hasAttribute("disabled")).toBe(false);
    return button;
  });
  await pointer.click(trigger);
  await screen.findByRole("dialog");
  await pointer.type(screen.getByLabelText("Current password"), "old-password");
  await pointer.type(screen.getByLabelText("New password"), "new-password-123");
  await pointer.type(screen.getByLabelText("Confirm new password"), "new-password-123{Enter}");

  expect(await screen.findByText("Password changed")).toBeTruthy();
  await waitFor(() => expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull());

  await pointer.click(trigger);
  const submit = await waitFor(() => {
    const button = document.querySelector<HTMLElement>(
      '[data-slot="dialog-content"] button[type="submit"]',
    );
    expect(button).not.toBeNull();
    return button;
  });
  expect(submit?.dataset.status).toBe("idle");
}
