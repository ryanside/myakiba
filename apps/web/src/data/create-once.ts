import type { Result } from "better-result";
import type { ApiFailure } from "./api";

const everyUnsaved = new Set<Map<string, string>>();

export function forgetUnsavedCreates() {
  for (const unsaved of everyUnsaved) unsaved.clear();
}

export function createOnce<Body extends object, Output>(
  send: (body: Body & { readonly commitId: string }) => Promise<Result<Output, ApiFailure>>,
) {
  const unsaved = new Map<string, string>();
  everyUnsaved.add(unsaved);
  return async (body: Body): Promise<Result<Output, ApiFailure>> => {
    const key = JSON.stringify(body);
    const commitId = unsaved.get(key) ?? crypto.randomUUID();
    unsaved.set(key, commitId);
    const answer = await send({ ...body, commitId });
    if (answer.isOk() && unsaved.get(key) === commitId) unsaved.delete(key);
    return answer;
  };
}
