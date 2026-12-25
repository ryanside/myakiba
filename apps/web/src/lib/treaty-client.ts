import { env } from "@myakiba/env/web";
import { treaty } from "@elysiajs/eden";
import type { App } from "@server/index";
import { fetchRead, REQUEST_LIMIT_MS } from "@/lib/ask-again";
import { recheckSession } from "@/lib/auth-client";

const SAFE_TO_SEND_AGAIN: ReadonlySet<string | undefined> = new Set(["GET", "PUT", "DELETE"]);

const isSafeToSendAgain = (method: string | undefined) => SAFE_TO_SEND_AGAIN.has(method);

export const app = treaty<App>(env.VITE_SERVER_URL, {
  parseDate: false,
  fetch: {
    credentials: "include",
  },
  fetcher: ((input, init) =>
    init?.method === "GET" ? fetchRead(input, init) : fetch(input, init)) as typeof fetch,
  onRequest: (_path, { method }) =>
    isSafeToSendAgain(method) ? { signal: AbortSignal.timeout(REQUEST_LIMIT_MS) } : {},
  onResponse: async (response) => {
    if (response.status === 401) await recheckSession();
  },
});
