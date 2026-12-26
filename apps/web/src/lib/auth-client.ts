import { createAuthClient } from "better-auth/react";
import { adminClient, usernameClient, inferAdditionalFields } from "better-auth/client/plugins";
import type { auth } from "@myakiba/auth/server";
import { OTHER_ACCOUNT_STATUS, SHOWN_ACCOUNT_PARAM } from "@myakiba/contracts/shared/shown-account";
import { env } from "@myakiba/env/web";
import { Result } from "better-result";
import { AuthRequestFailed } from "@/lib/errors/auth-request-failed";
import { accountSentFor, sendFor } from "@/lib/signed-in-account";

const client = createAuthClient({
  baseURL: env.VITE_SERVER_URL,
  plugins: [usernameClient(), adminClient(), inferAdditionalFields<typeof auth>()],
  // `recheckOnReturn` does it, for a window that gets focus too.
  sessionOptions: { refetchOnWindowFocus: false },
  fetchOptions: {
    plugins: [
      {
        id: "shown-account",
        name: "Shown account",
        // Runs while the call's caller still does, unlike `onRequest`, so it finds its `sendFor`.
        init: (url, options) => {
          const account = accountSentFor();
          if (account === null) return { url };
          const query = { ...options?.query, [SHOWN_ACCOUNT_PARAM]: account };
          return { url, options: { ...options, query } };
        },
      },
    ],
    onError: async ({ error }) => {
      if (error.status === OTHER_ACCOUNT_STATUS) await recheckSession("other-account");
    },
  },
});

/** The calls that work whoever is signed in, so they name no account. `forAccount` has the rest. */
export const authClient: Pick<
  typeof client,
  | "$Infer"
  | "$store"
  | "useSession"
  | "getSession"
  | "signIn"
  | "signUp"
  | "signOut"
  | "requestPasswordReset"
  | "resetPassword"
  | "isUsernameAvailable"
> = client;

export type AccountClient = typeof client;

/** Makes a call that reads or changes `account`. The server refuses it when another is signed in. */
export const forAccount = <Value>(
  account: string | null,
  call: (accountClient: AccountClient) => Value,
): Value => sendFor(account, () => call(client));

export type User = typeof authClient.$Infer.Session.user;

const sessionAtom = authClient.$store.atoms.session;
if (!sessionAtom)
  throw new Error("Better Auth's client has no session store at $store.atoms.session");
type SessionState = ReturnType<typeof authClient.useSession>;
const sessionStore: {
  get: () => SessionState;
  set: (value: SessionState) => void;
  listen: (listener: (value: SessionState) => void) => () => void;
} = sessionAtom;

export function classifySession({
  data,
  error,
  isPending,
}: Pick<SessionState, "data" | "error" | "isPending">):
  | "pending"
  | "signed-in"
  | "signed-out"
  | "unavailable" {
  if (isPending) return "pending";
  if (data) return "signed-in";
  if (error && error.status !== 401) return "unavailable";
  return "signed-out";
}

/** What a Better Auth client call resolves with when it gets an answer. */
type AuthAnswer<Data> =
  | { readonly data: Data; readonly error: null }
  | {
      readonly data: null;
      readonly error: {
        readonly code?: string | undefined;
        readonly message?: string | undefined;
        readonly status: number;
        readonly statusText: string;
      };
    };

/** Reads a Better Auth answer without changing the server's refusal text. */
function decodeAuthAnswer<Answer extends AuthAnswer<unknown>>(
  answer: Answer,
): Result<Extract<Answer, { readonly error: null }>["data"], AuthRequestFailed> {
  if (answer.error === null) return Result.ok(answer.data);
  const { code, message, status, statusText } = answer.error;
  return Result.err(
    new AuthRequestFailed({
      code: code ?? null,
      status,
      statusText,
      cause: answer.error,
      message: message ?? "",
    }),
  );
}

/** Owns the request so a fetch rejection answers AuthRequestFailed too. */
export async function decodeAuth<Answer extends AuthAnswer<unknown>>(
  operation: () => PromiseLike<Answer>,
): Promise<Result<Extract<Answer, { readonly error: null }>["data"], AuthRequestFailed>> {
  const answered = await Result.tryPromise({
    try: async () => operation(),
    catch: (cause) =>
      new AuthRequestFailed({
        code: null,
        status: null,
        statusText: "",
        cause,
        message: "Couldn't connect. Check your connection and try again.",
      }),
  });
  return answered.andThen(decodeAuthAnswer);
}

/** Signs out or deletes the account, and on success settles the session store as signed out. */
export async function endSession(
  operation: () => Promise<AuthAnswer<unknown>>,
): Promise<Result<void, AuthRequestFailed>> {
  const ended = await decodeAuth(operation);
  if (ended.isErr()) return Result.err(ended.error);
  // Sign-in pages reload the page, and signup creates no session until email verification.
  // Until then, stale checks cannot restore this session.
  sessionStore.listen((state) => {
    if (state.data || state.error) settleSignedOut();
  });
  settleSignedOut();
  return Result.ok();
}

function settleSignedOut() {
  sessionStore.set({
    data: null,
    error: null,
    isPending: false,
    isRefetching: false,
    refetch: sessionStore.get().refetch,
  });
}

export const REQUEST_LIMIT_MS = 30_000;

let checkingSession: Promise<void> | undefined;
let checkingAgain: Promise<void> | undefined;

/**
 * Checks the session after a refused request. A check already out answers for a session that
 * ended, but it can be too old to know of another account's.
 */
export async function recheckSession(refusal: "signed-out" | "other-account") {
  if (classifySession(sessionStore.get()) === "signed-out") return;
  await (refusal === "other-account" ? checkFromNow() : check());
}

const check = (): Promise<void> => (checkingSession ??= checkSession());

/** Checks the session once more after the check that is out, if one is. Calls meanwhile share it. */
function checkFromNow(): Promise<void> {
  if (checkingSession === undefined) return check();
  checkingAgain ??= checkAfter(checkingSession);
  return checkingAgain;
}

async function checkAfter(running: Promise<void>) {
  try {
    await running;
  } finally {
    checkingAgain = undefined;
  }
  await check();
}

async function checkSession() {
  try {
    const limit = Promise.withResolvers<null>();
    AbortSignal.timeout(REQUEST_LIMIT_MS).addEventListener("abort", () => limit.resolve(null));
    await Promise.race([sessionStore.get().refetch(), limit.promise]);
  } finally {
    checkingSession = undefined;
  }
}

/** How often a person who keeps leaving and coming back has the session checked. */
const RETURN_CHECK_MS = 1000;
/** A tab that shows again also gets focus, first or second depending on the browser. */
const SAME_RETURN_MS = 250;

/**
 * Checks the session when the person comes back to this window, whether it was hidden or only
 * lost focus, because another of the site's addresses cannot tell this one that it changed.
 */
export function recheckOnReturn(): () => void {
  let returnedAt = -Infinity;
  let checkedAt = -Infinity;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  const checkReturn = () => {
    waiting = undefined;
    checkedAt = Date.now();
    void checkFromNow();
  };
  const onReturn = ({ type }: Event) => {
    if (document.visibilityState === "hidden") return;
    // On a sign-in page the captcha takes the focus and gives it back.
    if (type === "focus" && classifySession(sessionStore.get()) === "signed-out") return;
    const now = Date.now();
    if (now - returnedAt < SAME_RETURN_MS) return;
    returnedAt = now;
    waiting ??= setTimeout(checkReturn, Math.max(0, checkedAt + RETURN_CHECK_MS - now));
  };
  window.addEventListener("focus", onReturn);
  document.addEventListener("visibilitychange", onReturn);
  return () => {
    clearTimeout(waiting);
    window.removeEventListener("focus", onReturn);
    document.removeEventListener("visibilitychange", onReturn);
  };
}
