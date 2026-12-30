import { expect, test } from "bun:test";
import { cookiesOf, linkIn, wholeApp } from "../../test/whole-app";

const { app, mails, send } = await wholeApp();
const { publicRoutes } = await import("./public-routes");

const AUTH_READS = ["get-session", "list-sessions", "list-accounts", "ok"];
const paths = (routes: readonly { readonly method: string; readonly path: string }[]) =>
  [...new Set(routes.filter(({ method }) => method === "GET").map(({ path }) => path))]
    .filter((path) => path.startsWith("/api") || path === "/health")
    .map((path) => path.replaceAll(/:[^/]+/gu, "x"));

/** The server's own answers that anybody may ask for, so a proxy may give one person's to the next. */
const PUBLIC = paths(publicRoutes.routes).filter((path) => !path.endsWith("*"));
const PRIVATE = [
  ...paths(app.routes).filter((path) => !path.endsWith("*") && !PUBLIC.includes(path)),
  ...AUTH_READS.map((name) => `/api/auth/${name}`),
];
const QUERY = "?today=2026-06-01&month=6&year=2026&view=items&query=miku&search=miku&ids=x&match=x";

async function signIn() {
  const collector = { email: "collector@example.com", password: "password-1234" };
  await send("/api/auth/sign-up/email", { body: { ...collector, name: "Collector" } });
  return cookiesOf(await send(linkIn(mails.at(-1)).href));
}

/** A cache may keep an answer that says so, or one that carries a date or tag to check it by. */
function mayBeKept({ headers }: Response): boolean {
  const directives = (headers.get("cache-control") ?? "").toLowerCase().split(/\s*,\s*/u);
  if (directives.includes("no-store")) return false;
  const allowed = directives.some((directive) =>
    /^(?:public|immutable|private|must-revalidate|(?:s-maxage|max-age|stale-while-revalidate|stale-if-error)=0*[1-9]\d*)$/u.test(
      directive,
    ),
  );
  return allowed || ["expires", "etag", "last-modified"].some((name) => headers.has(name));
}

test("nobody may keep an answer the server gives without a session, or an old one is shown as new", async () => {
  expect(PUBLIC.length).toBeGreaterThan(1);
  const caching = await Promise.all(
    PUBLIC.map(async (path) => {
      const { headers } = await send(path);
      return [path, headers.get("cache-control")] as const;
    }),
  );
  expect(caching).toEqual(PUBLIC.map((path) => [path, "no-store"]));
});

test("no answer about a collector says that a browser or a proxy may keep it", async () => {
  const cookie = await signIn();
  const kept: string[] = [];
  let answered = 0;
  for (const path of PRIVATE) {
    for (const sent of [{}, { cookie }]) {
      const response = await send(`${path}${QUERY}`, sent);
      if (response.ok) answered += 1;
      if (mayBeKept(response)) kept.push(`${path} ${response.status}`);
    }
  }
  expect(kept).toEqual([]);
  expect(answered).toBeGreaterThan(20);
});
