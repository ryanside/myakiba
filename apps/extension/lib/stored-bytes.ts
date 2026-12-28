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

export function approximateStoredBytes(key: string, value: Stored): number {
  const json = JSON.stringify(value).replace(ESCAPED, "\\u0000");
  return encoder.encode(key).byteLength + encoder.encode(json).byteLength;
}
