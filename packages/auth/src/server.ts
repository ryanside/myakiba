import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getSessionCookie } from "better-auth/cookies";
import { db } from "@myakiba/db/client";
import * as schema from "@myakiba/db/schema/auth";
import { admin, captcha, username, openAPI } from "better-auth/plugins";
import { emailHarmony } from "better-auth-harmony";
import { Resend } from "resend";
import { redis } from "@myakiba/redis/client";
import { incrementWithTtl } from "@myakiba/redis/counter";
import { env } from "@myakiba/env/server";
import { dash } from "@better-auth/infra";
import { z } from "zod";
import { CURRENCIES, DATE_FORMATS } from "@myakiba/contracts/shared/constants";
import { generateUsername } from "@myakiba/contracts/shared/generated-username";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";

import { answerCreateRaces } from "./create-races";
import { sessionStorage } from "./session-list";
import { accessSessionStore } from "./session-store";
import { sendAuthEmail } from "./send-auth-email";

const SESSIONLESS_PASSWORD_AND_MAIL_ENDPOINTS = [
  "/sign-up/email",
  "/sign-in/email",
  "/sign-in/username",
  "/request-password-reset",
  "/send-verification-email",
];

const resend = new Resend(env.RESEND_API_KEY);
const sessions = sessionStorage(redis);

/** Better Auth leaves a user's name and image unbounded, and every session read loads them. */
const profileTextSchema = z.looseObject({
  name: z
    .string()
    .max(WRITE_LIMITS.name, `Name is longer than ${WRITE_LIMITS.name} characters`)
    .optional(),
  image: z
    .string()
    .max(WRITE_LIMITS.imageUrl, `Image URL is longer than ${WRITE_LIMITS.imageUrl} characters`)
    .nullish(),
});

const capProfileText = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== "/sign-up/email" && ctx.path !== "/update-user") return;
  const parsed = profileTextSchema.safeParse(ctx.body ?? {});
  if (parsed.success) return;
  throw new APIError("BAD_REQUEST", {
    code: "VALIDATION_ERROR",
    message: parsed.error.issues[0]?.message ?? "Invalid profile",
  });
});

const USER_DELETION_PATHS: ReadonlySet<string> = new Set([
  "/delete-user",
  "/delete-user/callback",
  "/admin/remove-user",
  "/dash/delete-user",
]);

const webOrigins = env.CORS_ORIGIN.split(",").map((origin) => origin.trim());

export const auth = betterAuth({
  appName: "myakiba",
  secondaryStorage: {
    get: async (key) => {
      return await accessSessionStore("get", () => redis.get(key));
    },
    set: async (key, value, ttl) => {
      await accessSessionStore("set", () => sessions.set(key, value, ttl));
    },
    delete: async (key) => {
      await accessSessionStore("delete", () => sessions.delete(key));
    },
    getAndDelete: async (key) => {
      return await redis.getdel(key);
    },
    increment: async (key, ttl) => {
      return await incrementWithTtl(redis, key, ttl);
    },
  },
  advanced: {
    database: {
      joins: true,
    },
    // The proxy in front of the server must overwrite this header or append to it, as Cloudflare
    // overwrites cf-connecting-ip, and be the only way to reach the server; a client sends any other
    // header it likes. Without the header, Better Auth keys dev and tests on 127.0.0.1 and
    // production on one shared bucket.
    ipAddress: {
      ipAddressHeaders: [env.CLIENT_IP_HEADER],
    },
  },
  database: answerCreateRaces(
    drizzleAdapter(db, {
      provider: "pg",
      schema,
    }),
  ),
  databaseHooks: {
    user: {
      create: {
        async before(user) {
          if (user.username) return { data: user };
          return { data: { ...user, username: generateUsername() } };
        },
      },
    },
    account: {
      delete: {
        // Better Auth deletes a user's account rows first, in a statement of their own, so a user
        // delete that then fails would leave a person who cannot sign in. Skipped here, the rows go
        // with the user row, by their foreign key.
        async before(_account, context) {
          return !USER_DELETION_PATHS.has(context?.path ?? "");
        },
      },
    },
  },
  hooks: {
    before: capProfileText,
  },
  trustedOrigins: webOrigins,
  // Better Auth sends a Google error here when it has forgotten the page the person started on.
  onAPIError: { errorURL: `${webOrigins[0]}/login?forgotten=true` },
  rateLimit: {
    enabled: true,
    storage: "secondary-storage",
    customRules: {
      "/send-verification-email": { window: 60, max: 1 },
      "/request-password-reset": { window: 60, max: 3 },
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendAuthEmail(resend, "reset", {
        from: env.RESEND_FROM_EMAIL,
        to: user.email,
        subject: "Reset your password",
        text: `Click the link to reset your password: ${url}`,
      });
    },
  },
  emailVerification: {
    autoSignInAfterVerification: true,
    sendOnSignUp: true,
    sendOnSignIn: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAuthEmail(resend, "verification", {
        from: env.RESEND_FROM_EMAIL,
        to: user.email,
        subject: "Verify your email address",
        text: `Click the link to verify your email: ${url}`,
      });
    },
  },
  socialProviders: {
    google: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    },
  },
  plugins: [
    captcha({
      provider: "cloudflare-turnstile",
      secretKey: env.TURNSTILE_SECRET_KEY,
      endpoints: SESSIONLESS_PASSWORD_AND_MAIL_ENDPOINTS,
    }),
    username(),
    emailHarmony({}),
    // The reference page loads an unpinned script from a CDN, so it stays off the production origin.
    ...(env.NODE_ENV === "production" ? [] : [openAPI()]),
    admin(),
    ...(env.BETTER_AUTH_API_KEY
      ? [
          dash({
            apiKey: env.BETTER_AUTH_API_KEY,
          }),
        ]
      : []),
  ],
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  session: {
    // Dash defaults an omitted value to true during plugin initialization. Set
    // false explicitly so Better Auth and Dash both use Redis-only sessions.
    // See https://github.com/better-auth/better-auth/issues/9370
    storeSessionInDatabase: false,
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60,
      strategy: "jwe",
    },
  },
  user: {
    deleteUser: {
      enabled: true,
    },
    additionalFields: {
      hasSeenOnboarding: {
        type: "boolean",
        required: false,
        defaultValue: false,
      },
      currency: {
        type: [...CURRENCIES],
        required: true,
        defaultValue: "USD",
        validator: { input: z.enum(CURRENCIES) },
      },
      dateFormat: {
        type: [...DATE_FORMATS],
        required: true,
        defaultValue: "MM/DD/YYYY",
        validator: { input: z.enum(DATE_FORMATS) },
      },
    },
  },
});

export const hasSessionCookie = (headers: Headers): boolean => getSessionCookie(headers) !== null;

type OpenAPISchema = Awaited<ReturnType<typeof auth.api.generateOpenAPISchema>>;
type OpenAPIPaths = OpenAPISchema["paths"];
type OpenAPIComponents = NonNullable<OpenAPISchema["components"]>;

let schemaPromise: ReturnType<typeof auth.api.generateOpenAPISchema> | undefined;
const getSchema = () => (schemaPromise ??= auth.api.generateOpenAPISchema());

export const OpenAPI = {
  getPaths: async (prefix = "/auth/api"): Promise<OpenAPIPaths> => {
    const { paths } = await getSchema();
    const reference: OpenAPIPaths = Object.create(null);

    for (const [path, pathItem] of Object.entries(paths)) {
      reference[prefix + path] = pathItem;

      for (const operation of Object.values(pathItem)) {
        if (operation) operation.tags = ["Better Auth"];
      }
    }

    return reference;
  },
  components: async (): Promise<OpenAPIComponents> => {
    const { components } = await getSchema();
    return components as OpenAPIComponents;
  },
} as const;
