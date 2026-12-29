import type { Result } from "better-result";
import type { ApiFailure } from "./api";

/** Under the 10 minutes the server keeps the answer to a commit id. */
const RETRY_WINDOW_MS = 9 * 60 * 1000;

export function createOnce<Body extends object, Output>(
  send: (body: Body & { readonly commitId: string }) => Promise<Result<Output, ApiFailure>>,
) {
  const unsaved = new Map<string, { readonly commitId: string; readonly expiresAt: number }>();
  return async (body: Body): Promise<Result<Output, ApiFailure>> => {
    const key = JSON.stringify(body);
    const now = Date.now();
    const waiting = unsaved.get(key);
    const sent =
      waiting && waiting.expiresAt > now
        ? waiting
        : { commitId: crypto.randomUUID(), expiresAt: now + RETRY_WINDOW_MS };
    unsaved.set(key, sent);
    const answer = await send({ ...body, commitId: sent.commitId });
    if (answer.isOk() && unsaved.get(key) === sent) unsaved.delete(key);
    return answer;
  };
}
