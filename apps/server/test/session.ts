import { mock } from "bun:test";
import { initLogger } from "evlog";

initLogger({ enabled: false });

/** Signs each request in as the user its x-test-user header names. Import it before any router. */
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
