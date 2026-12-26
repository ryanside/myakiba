import { Elysia } from "elysia";
import { auth } from "@myakiba/auth/server";
import {
  OTHER_ACCOUNT_MESSAGE,
  OTHER_ACCOUNT_STATUS,
  showsAnotherAccount,
} from "@myakiba/contracts/shared/shown-account";
import { Viewer } from "@/domain/viewer";

type Session = Awaited<ReturnType<typeof auth.api.getSession>>;

// A route inside privateApi can also set `auth: true`, so the macro can run twice for one request.
const sessions = new WeakMap<Request, Promise<Session>>();

export const betterAuth = new Elysia({ name: "better-auth" }).macro({
  auth: {
    async resolve({ status, request }) {
      let pending = sessions.get(request);
      if (!pending) {
        pending = auth.api.getSession({ headers: request.headers });
        sessions.set(request, pending);
      }
      const session = await pending;

      if (!session) return status(401);
      if (showsAnotherAccount(request, session.user.id))
        return status(OTHER_ACCOUNT_STATUS, OTHER_ACCOUNT_MESSAGE);
      return {
        user: session.user,
        viewer: Viewer.fromSession(session),
      };
    },
  },
});
