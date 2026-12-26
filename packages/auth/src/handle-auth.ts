import {
  OTHER_ACCOUNT_MESSAGE,
  OTHER_ACCOUNT_STATUS,
  SHOWN_ACCOUNT_PARAM,
  showsAnotherAccount,
} from "@myakiba/contracts/shared/shown-account";
import { env } from "@myakiba/env/server";
import { auth } from "./server";

/**
 * Answers a Better Auth request. A proxy that appends to the header puts the address it saw last,
 * after whatever the client sent, so Better Auth and its plugins are shown that one alone. Left with
 * several, Better Auth counts the client in the shared bucket and its dashboard takes the first.
 *
 * A request that names the account its page shows is refused when another is signed in, so a page
 * left open can neither change nor read that account.
 */
export async function handleAuth(request: Request): Promise<Response> {
  const addresses = request.headers.get(env.CLIENT_IP_HEADER)?.split(",") ?? [];
  if (addresses.length > 1) {
    request.headers.set(env.CLIENT_IP_HEADER, addresses.at(-1)?.trim() ?? "");
  }
  if (new URL(request.url).searchParams.has(SHOWN_ACCOUNT_PARAM)) {
    const session = await auth.api.getSession({
      headers: request.headers,
      query: { disableRefresh: true },
    });
    if (session && showsAnotherAccount(request, session.user.id))
      return Response.json({ message: OTHER_ACCOUNT_MESSAGE }, { status: OTHER_ACCOUNT_STATUS });
  }
  return auth.handler(request);
}
