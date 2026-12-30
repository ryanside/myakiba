import type { Result } from "better-result";
import type { ApiFailure } from "./api";

export function createOnce<Body extends object, Output>(
  send: (body: Body & { readonly commitId: string }) => Promise<Result<Output, ApiFailure>>,
) {
  const unsaved = new Map<string, string>();
  return async (body: Body): Promise<Result<Output, ApiFailure>> => {
    const key = JSON.stringify(body);
    const commitId = unsaved.get(key) ?? crypto.randomUUID();
    unsaved.set(key, commitId);
    const answer = await send({ ...body, commitId });
    if (answer.isOk() && unsaved.get(key) === commitId) unsaved.delete(key);
    return answer;
  };
}
