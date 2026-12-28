import { Elysia } from "elysia";
import { auth } from "@myakiba/auth/server";
import { Viewer } from "@/domain/viewer";

type Session = Awaited<ReturnType<typeof auth.api.getSession>>;

const oneLookupPerRequest = new WeakMap<Request, Promise<Session>>();

export const betterAuth = new Elysia({ name: "better-auth" }).macro({
  auth: {
    async resolve({ status, request }) {
      let pending = oneLookupPerRequest.get(request);
      if (!pending) {
        pending = auth.api.getSession({ headers: request.headers });
        oneLookupPerRequest.set(request, pending);
      }
      const session = await pending;

      if (!session) return status(401);
      return {
        user: session.user,
        viewer: Viewer.fromSession(session),
      };
    },
  },
});
