import { env } from "@myakiba/env/web";
import { treaty } from "@elysiajs/eden";
import type { App } from "@server/index";
import { recheckSession } from "@/lib/auth-client";

/**
 * Order edits save one at a time, each after the one before it and its refetch, so a request that
 * never answers would hold every later one. Past the limit it fails like any unanswered request.
 */
const REQUEST_LIMIT_MS = 30_000;

export const app = treaty<App>(env.VITE_SERVER_URL, {
  parseDate: false,
  fetch: {
    credentials: "include",
  },
  // Eden asks again once it has made an upload's body, which is a FormData. Uploads have no limit.
  onRequest: (_path, { body }) => ({
    signal: body instanceof FormData ? null : AbortSignal.timeout(REQUEST_LIMIT_MS),
  }),
  onResponse: async (response) => {
    if (response.status === 401) await recheckSession();
  },
});
