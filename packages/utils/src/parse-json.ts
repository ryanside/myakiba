import { Result } from "better-result";
import type { z } from "zod";
import { InvalidJson } from "./errors/invalid-json";
import { JsonSchemaMismatch } from "./errors/json-schema-mismatch";

/** What any JSON text decodes to. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

/** Decodes JSON whose shape the caller checks itself. `parseJson` checks it with a schema. */
export function decodeJson(text: string): Result<JsonValue, InvalidJson> {
  return Result.try({
    try: () => JSON.parse(text),
    catch: () => new InvalidJson(),
  });
}

export function parseJson<T>(
  schema: z.ZodType<T>,
  text: string,
): Result<T, InvalidJson | JsonSchemaMismatch> {
  const decoded = decodeJson(text);
  if (decoded.isErr()) return decoded;
  const parsed = schema.safeParse(decoded.value);
  return parsed.success
    ? Result.ok(parsed.data)
    : Result.err(new JsonSchemaMismatch({ cause: parsed.error }));
}
