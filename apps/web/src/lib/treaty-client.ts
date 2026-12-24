import { env } from "@myakiba/env/web";
import { treaty } from "@elysiajs/eden";
import type { App } from "@server/index";
import { recheckSession, REQUEST_LIMIT_MS } from "@/lib/auth-client";

const isSafeToSendAgain = (method: string | undefined) => method === "GET" || method === "PUT";

export const app = treaty<App>(env.VITE_SERVER_URL, {
  parseDate: false,
  fetch: {
    credentials: "include",
  },
  onRequest: (_path, { method }) =>
    isSafeToSendAgain(method) ? { signal: AbortSignal.timeout(REQUEST_LIMIT_MS) } : {},
  onResponse: async (response) => {
    if (response.status === 401) await recheckSession();
  },
});
