import { env } from "@myakiba/env/web";
import { treaty } from "@elysiajs/eden";
import type { App } from "@server/index";
import { recheckSession, REQUEST_LIMIT_MS } from "@/lib/auth-client";

export const app = treaty<App>(env.VITE_SERVER_URL, {
  parseDate: false,
  fetch: {
    credentials: "include",
  },
  // Order edits save one at a time, so a PUT that never answers, or a read an Order Fill waits for
  // after its own, would hold every later one. Past the limit it fails like any unanswered
  // request. No other method has one: a create that took longer may still have saved, and its retry
  // would create a second record.
  onRequest: (_path, { method }) =>
    method === "GET" || method === "PUT" ? { signal: AbortSignal.timeout(REQUEST_LIMIT_MS) } : {},
  onResponse: async (response) => {
    if (response.status === 401) await recheckSession();
  },
});
