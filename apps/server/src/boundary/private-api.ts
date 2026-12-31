import { Elysia, ParseError } from "elysia";
import { evlog } from "evlog/elysia";
import { betterAuth } from "@/middleware/better-auth";

function valuesByKey<Value extends string | File>(
  entries: Iterable<[string, Value]>,
): Record<string, Value | Value[]> {
  const values: Record<string, Value | Value[]> = Object.create(null);
  for (const [key, value] of entries) {
    const sent = values[key];
    if (Array.isArray(sent)) sent.push(value);
    else values[key] = sent === undefined ? value : [sent, value];
  }
  return values;
}

/**
 * Elysia picks a body parser from the client's Content-Type, and its form parser turns a key such as
 * `ids[3]` into a list of that length before the session check. Null keeps it from running, and no
 * body schema accepts null, so a form answers 422 unread.
 */
const jsonBody = ({ request }: { request: Request }, contentType: string) =>
  contentType === "application/json" ? request.json() : null;

const isMultipart = (request: Request) =>
  request.headers.get("content-type")?.startsWith("multipart/form-data") ?? false;

async function formFields(request: Request) {
  const form = await request.formData().catch((error: Error) => {
    throw new ParseError(error);
  });
  return valuesByKey(form);
}

export function privateApi<const Prefix extends string>(prefix: Prefix) {
  return new Elysia({ prefix })
    .onParse(jsonBody)
    .onTransform((ctx) => {
      // Elysia parses the query of a route with a Zod schema by splitting every value at its commas and
      // JSON-parsing one wrapped in brackets, so a search for "," arrives as `["", ""]`.
      // It types the query before validation as strings only, though its own parser yields lists too.
      Object.assign(ctx, { query: valuesByKey(new URL(ctx.request.url).searchParams) });
    })
    .macro({
      multipart: {
        async transform(ctx) {
          if (isMultipart(ctx.request)) ctx.body = await formFields(ctx.request);
        },
      },
    })
    .use(betterAuth)
    .use(evlog())
    .guard({ auth: true });
}
