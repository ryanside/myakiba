import { env } from "@myakiba/env/server";
import { auth } from "./server";

/**
 * Answers a Better Auth request. A proxy that appends to the header puts the address it saw last,
 * after whatever the client sent, so Better Auth and its plugins are shown that one alone. Left with
 * several, Better Auth counts the client in the shared bucket and its dashboard takes the first.
 */
export function handleAuth(request: Request): Promise<Response> {
  const addresses = request.headers.get(env.CLIENT_IP_HEADER)?.split(",") ?? [];
  if (addresses.length > 1) {
    request.headers.set(env.CLIENT_IP_HEADER, addresses.at(-1)?.trim() ?? "");
  }
  return auth.handler(request);
}
