import { describe, expect, test } from "bun:test";
import { cookiesOf, linkIn, WEB_ORIGINS, wholeApp } from "../../test/whole-app";

const { app, env, mails, send } = await wholeApp();

const STRANGER = "https://stranger.test";
const API_PATHS = [...new Set(app.routes.map((route) => route.path))]
  .filter((path) => path.startsWith("/api") || path === "/health")
  .map((path) => path.replaceAll(/:[^/]+/gu, "x").replace("*", "get-session"));
const collector = { name: "Collector", email: "collector@example.com", password: "password-1234" };

async function letsIn(origin: string) {
  const refused: string[] = [];
  for (const path of API_PATHS) {
    for (const method of ["OPTIONS", "GET"]) {
      const { headers } = await send(path, { method, origin });
      if (headers.get("access-control-allow-origin") !== origin) refused.push(`${method} ${path}`);
    }
  }
  return refused;
}

test("the tests run with two web addresses, so code that reads the list as one goes red", () => {
  expect(WEB_ORIGINS.length).toBeGreaterThan(1);
});

describe.each(WEB_ORIGINS)("the web app at %s", (origin) => {
  test("may read every API answer", async () => {
    expect(API_PATHS.length).toBeGreaterThan(40);
    expect(await letsIn(origin)).toEqual([]);
  });

  test("may sign a person up, mail them and sign them in", async () => {
    const person = { ...collector, email: `${new URL(origin).hostname}@example.com` };
    const signedUp = await send("/api/auth/sign-up/email", {
      origin,
      body: { ...person, callbackURL: `${origin}/dashboard` },
    });
    expect(signedUp.status).toBe(200);
    const verified = await send(linkIn(mails.at(-1)).href, { origin });
    expect(verified.headers.get("location")).toBe(`${origin}/dashboard`);

    const cookie = cookiesOf(verified);
    const answers = {
      reset: await send("/api/auth/request-password-reset", {
        origin,
        body: { email: person.email, redirectTo: `${origin}/reset-password` },
      }),
      google: await send("/api/auth/sign-in/social", {
        origin,
        body: { provider: "google", callbackURL: `${origin}/dashboard` },
      }),
      signOut: await send("/api/auth/sign-out", { origin, cookie, body: {} }),
    };
    const statuses = Object.entries(answers).map(([name, { status }]) => [name, status]);
    expect(Object.fromEntries(statuses)).toEqual({ reset: 200, google: 200, signOut: 200 });
  });
});

test("another site may read nothing and sign nobody in", async () => {
  expect(await letsIn(STRANGER)).toHaveLength(API_PATHS.length * 2);
  const response = await send("/api/auth/sign-in/email", {
    origin: STRANGER,
    cookie: "better-auth.session_token=x",
    body: collector,
  });
  expect(response.status).toBe(403);
});

test("a Google sign-in nobody remembers goes to a page of one of the web addresses", async () => {
  const response = await send("/api/auth/callback/google?code=1");
  const { origin, pathname } = new URL(response.headers.get("location") ?? "");
  expect(WEB_ORIGINS).toContain(origin);
  expect(pathname).toBe("/login");
});

test("every mail comes from this server's sender and links to this server", async () => {
  const [origin = ""] = WEB_ORIGINS;
  const email = "mailed@example.com";
  await send("/api/auth/sign-up/email", { origin, body: { ...collector, email } });
  await send(linkIn(mails.at(-1)).href, { origin });
  await send("/api/auth/request-password-reset", {
    origin,
    body: { email, redirectTo: `${origin}/reset-password` },
  });
  expect(mails.filter(({ to }) => to === email)).toHaveLength(2);
  for (const mail of mails) {
    expect(mail.from).toBe(env.RESEND_FROM_EMAIL);
    expect(linkIn(mail).origin).toBe(new URL(env.BETTER_AUTH_URL).origin);
  }
});
