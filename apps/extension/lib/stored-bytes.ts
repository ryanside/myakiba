export type Stored =
  | string
  | number
  | boolean
  | null
  | readonly Stored[]
  | { readonly [key: string]: Stored | undefined };

const encoder = new TextEncoder();

/** What Chrome stores as a six-byte `\uXXXX` escape and JSON.stringify writes as itself. */
const ESCAPED = /[<\u2028\u2029]/g;

/**
 * The bytes Chrome's `storage.local` quota counts for an item: the key's UTF-8 plus the value as Chromium's JSONWriter
 * writes it. Chrome writes a number past int32, such as a time, a few bytes longer than this counts, which the room
 * between MAX_PICK_STORE_BYTES and Chrome's quota covers. Firefox counts less.
 */
export function storedBytes(key: string, value: Stored): number {
  const json = JSON.stringify(value).replace(ESCAPED, "\\u0000");
  return encoder.encode(key).byteLength + encoder.encode(json).byteLength;
}
