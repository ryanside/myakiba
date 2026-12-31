import { afterAll, describe, expect, mock, spyOn, test } from "bun:test";
import { initLogger } from "evlog";
import Redis from "ioredis";
import * as z from "zod";
import * as authSchema from "@myakiba/db/schema/auth";
import { collection, item } from "@myakiba/db/schema/figure";
import { isGeneratedUsername } from "@myakiba/contracts/shared/generated-username";
import { parseJson } from "@myakiba/utils/parse-json";
import { createTestDatabase } from "../../test/database";
import { MEETINGS, comparable, everyRow } from "../../test/twice";
import type { Dump } from "../../test/twice";

const redisUrl = process.env.TEST_REDIS_URL;
if (!redisUrl) throw new Error("Set TEST_REDIS_URL to a Redis server this test can write to");
process.env.CLIENT_IP_HEADER = "x-forwarded-for";

const prefix = `twice-${crypto.randomUUID()}:`;
const redis = new Redis(redisUrl, { keyPrefix: prefix });
const unprefixed = new Redis(redisUrl);
await mock.module("@myakiba/redis/client", () => ({ redis }));

const mails: { readonly to: string; readonly subject: string; readonly text: string }[] = [];
await mock.module("resend", () => ({
  Resend: class {
    emails = {
      send: async (mail: (typeof mails)[number]) => {
        mails.push(mail);
        return { data: { id: "mail" }, error: null };
      },
    };
  },
}));
initLogger({ enabled: false });

const db = await createTestDatabase();
const { auth } = await import("@myakiba/auth/server");
const { publicRoutes } = await import("./public-routes");

const PASSWORD = "password-123456";
const NEW_PASSWORD = "password-654321";
const { password, internalAdapter } = await auth.$context;
const passwordHash = await password.hash(PASSWORD);

const encoded = (part: Body) => Buffer.from(JSON.stringify(part)).toString("base64url");
const googleIdToken = (email: string) =>
  `${encoded({ alg: "none" })}.${encoded({ sub: `google-${email}`, email, name: "Google", email_verified: true })}.`;
let googleEmail = "";

spyOn(globalThis, "fetch").mockImplementation(
  Object.assign(
    async (input: string | URL | Request) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith("https://oauth2.googleapis.com/token")) {
        return Response.json({
          access_token: "google-access",
          refresh_token: "google-refresh",
          expires_in: 3600,
          scope: "email",
          token_type: "Bearer",
          id_token: googleIdToken(googleEmail),
        });
      }
      return Response.json({ success: true });
    },
    { preconnect: () => {} },
  ),
);

type Body = { readonly [field: string]: string | boolean | null | Body };
type Call = { readonly method?: "GET" | "POST"; readonly path: string; readonly body?: Body };
type Jar = { readonly cookie: string; readonly address: string };

const newAddress = () => crypto.randomUUID();
const anonymous = (): Jar => ({ cookie: "", address: newAddress() });

const callAs =
  ({ cookie, address }: Jar) =>
  ({ method, path, body }: Call) =>
    publicRoutes.handle(
      new Request(`http://localhost:3000/api/auth${path}`, {
        method: method ?? "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3001",
          "x-captcha-response": "token",
          "x-forwarded-for": address,
          cookie,
        },
        body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
      }),
    );

function jarOf(response: Response): Jar {
  const cookies = new Map<string, string>();
  for (const entry of response.headers.getSetCookie()) {
    const [pair = ""] = entry.split(";");
    const [name = ""] = pair.split("=");
    if (pair === `${name}=`) cookies.delete(name);
    else cookies.set(name, pair);
  }
  return { cookie: [...cookies.values()].join("; "), address: newAddress() };
}

async function signedIn(name: string): Promise<Jar> {
  const response = await callAs(anonymous())({
    path: "/sign-in/email",
    body: { email: `${name}@example.com`, password: PASSWORD },
  });
  if (response.status !== 200) throw new Error(`${name} did not sign in: ${await response.text()}`);
  return jarOf(response);
}

const redirectSchema = z.object({ url: z.url() });

async function backFromGoogle(email: string) {
  const started = await callAs(anonymous())({
    path: "/sign-in/social",
    body: { provider: "google", callbackURL: "http://localhost:3001/dashboard" },
  });
  const { url } = redirectSchema.parse(await started.json());
  googleEmail = email;
  const state = new URL(url).searchParams.get("state");
  return {
    as: jarOf(started),
    call: { path: `/callback/google?code=1&state=${state}` },
  };
}

async function mailedLink(path: string, body: Body) {
  await callAs(anonymous())({ path, body });
  const link = /https?:\S+/u.exec(mails.at(-1)?.text ?? "")?.[0];
  if (!link) throw new Error(`${path} mailed no link`);
  mails.length = 0;
  return new URL(link);
}

const SEEDED = new Set(["collector", "admin", "unverified"]);

async function seed() {
  await db.delete(authSchema.user);
  const keys = await unprefixed.keys(`${prefix}*`);
  if (keys.length > 0) await unprefixed.del(...keys);
  mails.length = 0;
  for (const [name, verified] of [
    ["collector", true],
    ["admin", true],
    ["unverified", false],
  ] as const) {
    await db.insert(authSchema.user).values({
      id: name,
      name,
      username: name,
      email: `${name}@example.com`,
      normalizedEmail: `${name}@example.com`,
      emailVerified: verified,
      role: name === "admin" ? "admin" : "user",
    });
    await db.insert(authSchema.account).values({
      id: `${name}-password`,
      accountId: name,
      providerId: "credential",
      password: passwordHash,
      userId: name,
      updatedAt: new Date(),
    });
  }
  await db.insert(item).values({ id: "miku", ownerId: "collector", externalId: 1, title: "Miku" });
  await db.insert(collection).values({ id: "owned", userId: "collector", itemId: "miku" });
}

async function linkGoogle() {
  await db.insert(authSchema.account).values({
    id: "collector-google",
    accountId: "google-collector@example.com",
    providerId: "google",
    userId: "collector",
    accessToken: "old-access",
    refreshToken: "old-refresh",
    accessTokenExpiresAt: new Date(0),
    updatedAt: new Date(),
  });
}

const sessionSchema = z.object({ session: z.object({ userId: z.string() }) });

async function storedInRedis() {
  const stored = await unprefixed.keys(`${prefix}*`);
  const sessions = new Map<string, string>();
  const otherKeys = new Set<string>();
  for (const key of stored.map((name) => name.slice(prefix.length))) {
    if (/^[A-Za-z0-9]{32}$/u.test(key)) {
      // Two password changes at once each end what was signed in before, so one can end the other's.
      if (!(await internalAdapter.findSession(key))) continue;
      const value = await redis.get(key);
      const { session } = parseJson(sessionSchema, value ?? "").unwrap();
      sessions.set(key, session.userId);
    } else if (key.startsWith("verification:reset-password:")) otherKeys.add("a reset link");
    else if (!/^(?:active-sessions-|verification:auth-state:)|\|/u.test(key)) otherKeys.add(key);
  }
  const people = [...new Set(sessions.values())];
  const lists = await Promise.all(people.map((id) => internalAdapter.listSessions(id)));
  const listed = new Set(lists.flat().map(({ token }) => token));
  return {
    sessions: sessions.size,
    signedIn: people.map((id) => (SEEDED.has(id) ? id : "a new person")).toSorted(),
    unlistedSessions: [...sessions.keys()].filter((token) => !listed.has(token)).length,
    otherKeys: [...otherKeys].toSorted(),
  };
}

type Prepared = { readonly as: Jar; readonly call: Call };
type Write = {
  readonly prepare: () => Promise<Prepared | readonly [Prepared, Prepared]>;
  readonly answers: number;
  readonly repeatStatuses?: readonly number[];
  readonly repeatRedirect?: RegExp;
  /** What a person who asks twice gets twice. Everything else happens once. */
  readonly perRequest?: "session" | "mail";
};

const as = (name: string, path: string, body?: Body) => async (): Promise<Prepared> => ({
  as: await signedIn(name),
  call: { path, body },
});
const signedOut = (path: string, body: Body) => async (): Promise<Prepared> => ({
  as: anonymous(),
  call: { path, body },
});
const signUp = { name: "New", email: "new@example.com", password: PASSWORD, username: "newcomer" };

type Writes = { readonly [route: string]: { readonly [name: string]: Write } };

const WRITES = {
  "POST /sign-up/email": {
    "": { prepare: signedOut("/sign-up/email", signUp), answers: 200, repeatStatuses: [400, 422] },
  },
  "POST /sign-in/email": {
    "": {
      prepare: signedOut("/sign-in/email", { email: "collector@example.com", password: PASSWORD }),
      answers: 200,
      perRequest: "session",
    },
    "before the email is verified": {
      prepare: signedOut("/sign-in/email", { email: "unverified@example.com", password: PASSWORD }),
      answers: 403,
      perRequest: "mail",
    },
  },
  "POST /sign-in/username": {
    "": {
      prepare: signedOut("/sign-in/username", { username: "collector", password: PASSWORD }),
      answers: 200,
      perRequest: "session",
    },
  },
  "POST /sign-in/social": {
    "": { prepare: signedOut("/sign-in/social", { provider: "google" }), answers: 200 },
  },
  "GET /callback/:id": {
    "replayed, of a new person": {
      prepare: () => backFromGoogle("google@example.com"),
      answers: 302,
      repeatRedirect: /[?&]error=(?:state_mismatch|unable_to_create_user)/u,
      perRequest: "session",
    },
    "replayed, of a person who has a password": {
      prepare: () => backFromGoogle("collector@example.com"),
      answers: 302,
      repeatRedirect: /[?&]error=state_mismatch/u,
      perRequest: "session",
    },
    "replayed, of a person who already uses Google": {
      prepare: async () => {
        await linkGoogle();
        return backFromGoogle("collector@example.com");
      },
      answers: 302,
      repeatRedirect: /[?&]error=state_mismatch/u,
      perRequest: "session",
    },
    "from two sign-ins of a new person": {
      prepare: async () => [
        await backFromGoogle("google@example.com"),
        await backFromGoogle("google@example.com"),
      ],
      answers: 302,
      repeatRedirect: /[?&]error=unable_to_create_user/u,
      perRequest: "session",
    },
    "from two sign-ins of a person who has a password": {
      prepare: async () => [
        await backFromGoogle("collector@example.com"),
        await backFromGoogle("collector@example.com"),
      ],
      answers: 302,
      perRequest: "session",
    },
  },
  "POST /link-social": {
    "": {
      prepare: as("collector", "/link-social", { provider: "google" }),
      answers: 200,
    },
  },
  "POST /unlink-account": {
    "": {
      prepare: async () => {
        await linkGoogle();
        return as("collector", "/unlink-account", { accountId: "collector-google" })();
      },
      answers: 200,
      repeatStatuses: [400],
    },
  },
  "POST /request-password-reset": {
    "": {
      prepare: signedOut("/request-password-reset", {
        email: "collector@example.com",
        redirectTo: "http://localhost:3001/reset-password",
      }),
      answers: 200,
      perRequest: "mail",
    },
  },
  "POST /reset-password": {
    "": {
      prepare: async () => {
        const link = await mailedLink("/request-password-reset", {
          email: "collector@example.com",
          redirectTo: "http://localhost:3001/reset-password",
        });
        const token = link.pathname.split("/").at(-1) ?? "";
        return {
          as: anonymous(),
          call: { path: "/reset-password", body: { token, newPassword: NEW_PASSWORD } },
        };
      },
      answers: 200,
      repeatStatuses: [400],
    },
  },
  "POST /send-verification-email": {
    "": {
      prepare: signedOut("/send-verification-email", { email: "unverified@example.com" }),
      answers: 200,
      repeatStatuses: [429],
    },
  },
  "GET /verify-email": {
    "": {
      prepare: async () => {
        const link = await mailedLink("/send-verification-email", {
          email: "unverified@example.com",
        });
        return {
          as: anonymous(),
          call: { path: `/verify-email${link.search}` },
        };
      },
      answers: 302,
      perRequest: "session",
    },
  },
  "POST /sign-out": { "": { prepare: as("collector", "/sign-out"), answers: 200 } },
  "POST /update-user": {
    "": { prepare: as("collector", "/update-user", { currency: "JPY" }), answers: 200 },
    "to a new username": {
      prepare: as("collector", "/update-user", { username: "renamed" }),
      answers: 200,
    },
  },
  "POST /update-session": { "": { prepare: as("collector", "/update-session"), answers: 400 } },
  "POST /change-password": {
    "": {
      prepare: as("collector", "/change-password", {
        currentPassword: PASSWORD,
        newPassword: NEW_PASSWORD,
        revokeOtherSessions: true,
      }),
      answers: 200,
      repeatStatuses: [401],
      perRequest: "session",
    },
  },
  "POST /change-email": {
    "": {
      prepare: as("collector", "/change-email", { newEmail: "moved@example.com" }),
      answers: 400,
    },
  },
  "POST /delete-user": {
    "": {
      prepare: as("collector", "/delete-user", { password: PASSWORD }),
      answers: 200,
      repeatStatuses: [401],
    },
  },
  "GET /delete-user/callback": {
    "": {
      prepare: async () => ({
        as: await signedIn("collector"),
        call: { path: "/delete-user/callback?token=unknown" },
      }),
      answers: 404,
    },
  },
  "POST /callback/:id": {
    "": { prepare: () => backFromGoogle("google@example.com"), answers: 302 },
  },
  "POST /get-session": { "": { prepare: as("collector", "/get-session"), answers: 405 } },
  "GET /get-session": {
    "": {
      prepare: async () => ({
        as: await signedIn("collector"),
        call: { path: "/get-session" },
      }),
      answers: 200,
    },
  },
  "POST /revoke-session": {
    "": {
      prepare: async () => {
        const jar = await signedIn("collector");
        const other = await signedIn("collector");
        const token = decodeURIComponent(/session_token=([^.;]+)/u.exec(other.cookie)?.[1] ?? "");
        return { as: jar, call: { path: "/revoke-session", body: { token } } };
      },
      answers: 200,
    },
  },
  "POST /revoke-sessions": {
    "": { prepare: as("collector", "/revoke-sessions"), answers: 200, repeatStatuses: [401] },
  },
  "POST /revoke-other-sessions": {
    "": {
      prepare: async () => {
        await signedIn("collector");
        return as("collector", "/revoke-other-sessions")();
      },
      answers: 200,
    },
  },
  "POST /get-access-token": {
    "": {
      prepare: async () => {
        await linkGoogle();
        return as("collector", "/get-access-token", { accountId: "collector-google" })();
      },
      answers: 200,
    },
  },
  "POST /refresh-token": {
    "": {
      prepare: async () => {
        await linkGoogle();
        return as("collector", "/refresh-token", { accountId: "collector-google" })();
      },
      answers: 200,
    },
  },
  "POST /admin/create-user": {
    "": {
      prepare: as("admin", "/admin/create-user", {
        name: "New",
        email: "new@example.com",
        password: PASSWORD,
      }),
      answers: 200,
      repeatStatuses: [400],
    },
  },
  "POST /admin/update-user": {
    "": {
      prepare: as("admin", "/admin/update-user", {
        userId: "collector",
        data: { name: "Renamed" },
      }),
      answers: 200,
    },
  },
  "POST /admin/set-role": {
    "": {
      prepare: as("admin", "/admin/set-role", { userId: "collector", role: "admin" }),
      answers: 200,
    },
  },
  "POST /admin/ban-user": {
    "": { prepare: as("admin", "/admin/ban-user", { userId: "collector" }), answers: 200 },
  },
  "POST /admin/unban-user": {
    "": { prepare: as("admin", "/admin/unban-user", { userId: "collector" }), answers: 200 },
  },
  "POST /admin/impersonate-user": {
    "": {
      prepare: as("admin", "/admin/impersonate-user", { userId: "collector" }),
      answers: 200,
      perRequest: "session",
    },
  },
  "POST /admin/stop-impersonating": {
    "": {
      prepare: async () => {
        const admin = await signedIn("admin");
        const started = await callAs(admin)({
          path: "/admin/impersonate-user",
          body: { userId: "collector" },
        });
        const { cookie } = jarOf(started);
        return {
          as: { cookie, address: newAddress() },
          call: { path: "/admin/stop-impersonating" },
        };
      },
      answers: 200,
    },
  },
  "POST /admin/revoke-user-session": {
    "": {
      prepare: async () => {
        const other = await signedIn("collector");
        const sessionToken = decodeURIComponent(
          /session_token=([^.;]+)/u.exec(other.cookie)?.[1] ?? "",
        );
        return as("admin", "/admin/revoke-user-session", { sessionToken })();
      },
      answers: 200,
    },
  },
  "POST /admin/revoke-user-sessions": {
    "": {
      prepare: async () => {
        await signedIn("collector");
        return as("admin", "/admin/revoke-user-sessions", { userId: "collector" })();
      },
      answers: 200,
    },
  },
  "POST /admin/remove-user": {
    "": {
      prepare: as("admin", "/admin/remove-user", { userId: "collector" }),
      answers: 200,
      repeatStatuses: [404],
    },
  },
  "POST /admin/set-user-password": {
    "": {
      prepare: as("admin", "/admin/set-user-password", {
        userId: "collector",
        newPassword: NEW_PASSWORD,
      }),
      answers: 200,
    },
  },
} satisfies Writes;

const READS = [
  "GET /account-info",
  "GET /admin/get-user",
  "POST /admin/has-permission",
  "POST /admin/list-user-sessions",
  "GET /admin/list-users",
  "GET /error",
  "POST /is-username-available",
  "GET /list-accounts",
  "GET /list-sessions",
  "GET /ok",
  "GET /open-api/generate-schema",
  "GET /reference",
  "GET /reset-password/:token",
  "POST /verify-password",
];

const cases = Object.entries<Writes[string]>(WRITES).flatMap(([route, writes]) =>
  Object.entries<Write>(writes).map(
    ([name, write]) => [`${route} ${name}`.trim(), route, write] as const,
  ),
);

const personSchema = z.looseObject({ username: z.string() });
const signInSchema = z.looseObject({ password: z.string().nullable() });
type Row = Dump[string][number];

function nameless(row: Row): Row {
  const { username, ...person } = personSchema.parse(row);
  return { ...person, username: isGeneratedUsername(username) ? "generated" : username } as Row;
}

function saltless(row: Row): Row {
  const { password: hash, ...signIn } = signInSchema.parse(row);
  return {
    ...signIn,
    password: hash === passwordHash ? "the old one" : hash && "a new one",
  } as Row;
}

async function rowsNow(): Promise<Dump> {
  const { user = [], account = [], ...others } = await everyRow();
  return { ...others, user: user.map(nameless), account: account.map(saltless) };
}

const withoutState = (location: string | null) =>
  location?.replaceAll(/(state|code_challenge)=[^&]+/gu, "$1=…") ?? null;

async function start(route: string, write: Write) {
  const method = route.startsWith("GET ") ? "GET" : "POST";
  await seed();
  const prepared = await write.prepare();
  const [first, second] = "call" in prepared ? [prepared, prepared] : prepared;
  mails.length = 0;
  const before = await everyRow();
  const request = (sent: Prepared) => async () => {
    const response = await callAs(sent.as)({ ...sent.call, method });
    return { status: response.status, to: withoutState(response.headers.get("location")) };
  };
  return {
    first: request(first),
    second: request(second),
    left: async () => ({
      rows: comparable(await rowsNow(), before),
      ...(await storedInRedis()),
      mails: mails.map(({ to, subject }) => `${subject} to ${to}`),
    }),
  };
}

afterAll(async () => {
  const keys = await unprefixed.keys(`${prefix}*`);
  if (keys.length > 0) await unprefixed.del(...keys);
  redis.disconnect();
  unprefixed.disconnect();
});

test("every Better Auth endpoint is sent twice below or named as a read", () => {
  const routes = Object.values(auth.api).flatMap((endpoint) =>
    "path" in endpoint && endpoint.path
      ? [endpoint.options.method].flat().map((method) => `${method} ${endpoint.path}`)
      : [],
  );
  expect([...Object.keys(WRITES), ...READS].toSorted()).toEqual([...new Set(routes)].toSorted());
});

describe("two of the same auth write at once leave what one leaves", () => {
  test.each(cases)(
    "%s",
    async (_, route, write) => {
      const single = await start(route, write);
      const alone = await single.first();
      expect(alone.status).toBe(write.answers);
      const once = await single.left();
      for (const [how, meet] of MEETINGS) {
        const twice = await start(route, write);
        const [first, second] = await meet(twice.first, twice.second);
        const left = await twice.left();

        const [answered, repeated] =
          first.status === write.answers && first.to === alone.to
            ? [first, second]
            : [second, first];
        expect({ how, ...answered }).toEqual({ how, ...alone });
        expect([write.answers, ...(write.repeatStatuses ?? [])]).toContain(repeated.status);
        if (repeated.status === write.answers && !write.repeatRedirect?.test(repeated.to ?? "")) {
          expect({ how, to: repeated.to }).toEqual({ how, to: alone.to });
        }
        const extra = left.sessions - once.sessions;
        expect({ how, extra }).toEqual({
          how,
          extra: write.perRequest === "session" && extra === 1 ? 1 : 0,
        });
        expect({ how, ...left }).toEqual({
          how,
          ...once,
          sessions: left.sessions,
          mails: write.perRequest === "mail" ? [...once.mails, ...once.mails] : once.mails,
        });
      }
    },
    60_000,
  );
});
