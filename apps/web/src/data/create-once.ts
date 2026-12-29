import type { Result } from "better-result";
import { isRejection } from "./api";
import type { ApiFailure } from "./api";

/** Under the 10 minutes the server keeps the answer to a commit id. */
const RETRY_WINDOW_MS = 9 * 60 * 1000;

/**
 * Sends a create under a commit id that the same body keeps until the server answers, so a double
 * click, or a retry after a lost answer, makes one record.
 */
export function createOnce<Body extends object, Output>(
  send: (body: Body & { readonly commitId: string }) => Promise<Result<Output, ApiFailure>>,
) {
  const unanswered = new Map<string, { readonly commitId: string; readonly expiresAt: number }>();
  return async (body: Body): Promise<Result<Output, ApiFailure>> => {
    const key = JSON.stringify(body);
    const now = Date.now();
    const waiting = unanswered.get(key);
    const sent =
      waiting && waiting.expiresAt > now
        ? waiting
        : { commitId: crypto.randomUUID(), expiresAt: now + RETRY_WINDOW_MS };
    unanswered.set(key, sent);
    const answer = await send({ ...body, commitId: sent.commitId });
    const isAnswered = answer.isOk() || isRejection(answer.error);
    if (isAnswered && unanswered.get(key) === sent) unanswered.delete(key);
    return answer;
  };
}
