import { mock } from "bun:test";
import { initLogger } from "evlog";

initLogger({ enabled: false });

await mock.module("@myakiba/auth/server", () => ({
  auth: {
    handler: () => new Response(null, { status: 404 }),
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get("x-test-user");
        if (!id) return null;
        const emailVerified = headers.get("x-test-unverified") === null;
        return { user: { id, emailVerified, currency: "JPY" }, session: { id: `session-${id}` } };
      },
    },
  },
}));
