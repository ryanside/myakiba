import { createAuthClient } from "better-auth/react";
import { adminClient, usernameClient, inferAdditionalFields } from "better-auth/client/plugins";
import type { auth } from "@myakiba/auth/server";
import { env } from "@myakiba/env/web";
import { Result } from "better-result";
import { AuthRequestFailed } from "@/lib/errors/auth-request-failed";

export const authClient = createAuthClient({
  baseURL: env.VITE_SERVER_URL,
  plugins: [usernameClient(), adminClient(), inferAdditionalFields<typeof auth>()],
});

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

function decodeAuthAnswer<Answer extends AuthAnswer<unknown>>(
  answer: Answer,
): Result<Extract<Answer, { readonly error: null }>["data"], AuthRequestFailed> {
  if (answer.error === null) return Result.ok(answer.data);
  const { code, message, status, statusText } = answer.error;
  const shown = message || null;
  return Result.err(
    new AuthRequestFailed({
      code: code ?? null,
      status,
      statusText,
      cause: answer.error,
      shown,
      message: shown ?? `Better Auth answered ${status} without a message`,
    }),
  );
}

const NO_CONNECTION = "Couldn't connect. Check your connection and try again.";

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
        shown: NO_CONNECTION,
        message: NO_CONNECTION,
      }),
  });
  return answered.andThen(decodeAuthAnswer);
}

export async function endSession(
  operation: () => Promise<AuthAnswer<unknown>>,
): Promise<Result<void, AuthRequestFailed>> {
  const ended = await decodeAuth(operation);
  if (ended.isErr()) return Result.err(ended.error);
  staySignedOutUntilReload();
  return Result.ok();
}

function staySignedOutUntilReload() {
  sessionStore.listen((state) => {
    if (state.data || state.error) settleSignedOut();
  });
  settleSignedOut();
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

export async function recheckSession() {
  if (classifySession(sessionStore.get()) === "signed-out") return;
  checkingSession ??= checkSession();
  await checkingSession;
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
