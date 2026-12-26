import { OTHER_ACCOUNT_STATUS, SHOWN_ACCOUNT_PARAM } from "@myakiba/contracts/shared/shown-account";
import { env } from "@myakiba/env/web";
import { treaty } from "@elysiajs/eden";
import type { App } from "@server/index";
import { recheckSession, REQUEST_LIMIT_MS } from "@/lib/auth-client";
import { accountToSendFor } from "@/lib/signed-in-account";

const SAFE_TO_SEND_AGAIN: ReadonlySet<string | undefined> = new Set(["GET", "PUT", "DELETE"]);

const isSafeToSendAgain = (method: string | undefined) => SAFE_TO_SEND_AGAIN.has(method);

/**
 * Eden asks for a call's headers at once, while its caller still runs, and sends it later. So a
 * header holds the call's account until `fetcher` moves it to the URL.
 */
const ACCOUNT_HEADER = "x-shown-account";

const fetchAsAccount = (input: string, init: RequestInit) => {
  const headers = new Headers(init.headers);
  const account = headers.get(ACCOUNT_HEADER);
  if (account === null) return fetch(input, init);
  headers.delete(ACCOUNT_HEADER);
  const named = `${SHOWN_ACCOUNT_PARAM}=${encodeURIComponent(account)}`;
  return fetch(`${input}${input.includes("?") ? "&" : "?"}${named}`, { ...init, headers });
};

export const app = treaty<App>(env.VITE_SERVER_URL, {
  parseDate: false,
  fetch: {
    credentials: "include",
  },
  fetcher: fetchAsAccount as typeof fetch,
  headers: () => {
    const account = accountToSendFor();
    return account === null ? {} : { [ACCOUNT_HEADER]: account };
  },
  onRequest: (_path, { method }) =>
    isSafeToSendAgain(method) ? { signal: AbortSignal.timeout(REQUEST_LIMIT_MS) } : {},
  onResponse: async (response) => {
    if (response.status === 401) await recheckSession("signed-out");
    if (response.status === OTHER_ACCOUNT_STATUS) await recheckSession("other-account");
  },
});
