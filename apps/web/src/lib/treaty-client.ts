import { env } from "@myakiba/env/web";
import { treaty } from "@elysiajs/eden";
import type { App } from "@server/index";
import { recheckSession, REQUEST_LIMIT_MS } from "@/lib/auth-client";

export const app = treaty<App>(env.VITE_SERVER_URL, {
  parseDate: false,
  fetch: {
    credentials: "include",
  },
  // Order edits save one at a time, so a PUT that never answered, or the reads after an Order Fill,
  // would hold every later one. Past the limit they fail like any unanswered request. No other
  // method has a limit: a slow create may still have saved, and sending it again makes a second.
  onRequest: (_path, { method }) =>
    method === "GET" || method === "PUT" ? { signal: AbortSignal.timeout(REQUEST_LIMIT_MS) } : {},
  onResponse: async (response) => {
    if (response.status === 401) await recheckSession();
  },
});
