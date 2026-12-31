import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { evlog } from "evlog/elysia";
import { hasSessionCookie } from "@myakiba/auth/server";
import { MAX_ITEM_PICTURE_BYTES } from "@myakiba/contracts/mfc-items/picture";
import { MAX_ITEM_PAGE_BYTES } from "@myakiba/contracts/mfc-items/schema";
import { env } from "@myakiba/env/server";
import { openapi } from "@elysiajs/openapi";
import { staticPlugin } from "@elysiajs/static";
import { createHash } from "node:crypto";
import path from "node:path";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import * as z from "zod";
import { publicRoutes } from "./boundary/public-routes";
import { routes } from "./routes";

export type OpenAPIDocumentation = NonNullable<
  NonNullable<Parameters<typeof openapi>[0]>["documentation"]
>;

type AppOptions = {
  readonly drain: NonNullable<Parameters<typeof evlog>[0]>["drain"];
  readonly authDocs: OpenAPIDocumentation | undefined;
};

const MULTIPART_SLACK_BYTES = 64 * 1024;
const MAX_REQUEST_BODY_BYTES = MAX_ITEM_PAGE_BYTES + MAX_ITEM_PICTURE_BYTES + MULTIPART_SLACK_BYTES;

const PUBLIC_PATHS = publicRoutes.routes.map((route) => route.path);
const isPublicPath = (pathname: string): boolean =>
  PUBLIC_PATHS.some((publicPath) =>
    publicPath.endsWith("*")
      ? pathname.startsWith(publicPath.slice(0, -1))
      : pathname === publicPath,
  );
const needsSession = (pathname: string): boolean =>
  (pathname === "/api" || pathname.startsWith("/api/")) && !isPublicPath(pathname);

const resolveServerDistPath = (): string => {
  const candidates: readonly string[] = [
    ...(env.STATIC_ASSETS_DIR ? [env.STATIC_ASSETS_DIR] : []),
    path.resolve(process.cwd(), "dist"),
    path.resolve(process.cwd(), "apps/server/dist"),
  ];

  for (const candidate of candidates) {
    if (existsSync(path.resolve(candidate, "index.html"))) return candidate;
  }

  return path.resolve(process.cwd(), "dist");
};

/** The static plugin tests a string pattern with `pattern.includes(file)`, so only a RegExp excludes. */
const HTML_FILE = /\.html$/u;
const HASHED_FILE_HEADERS = { "Cache-Control": "public, max-age=31536000, immutable" };
const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";
/** Cloudflare Web Analytics, which Cloudflare adds to the pages it proxies. It reports to the page's own origin. */
const WEB_ANALYTICS_SCRIPT = "https://static.cloudflareinsights.com/beacon.min.js/";
const INLINE_SCRIPT = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gu;

function policyAllowingInlineScriptsOf(html: string): string {
  const hashes = [...html.matchAll(INLINE_SCRIPT)].map(
    ([, script = ""]) => `'sha256-${createHash("sha256").update(script).digest("base64")}'`,
  );
  return [
    "default-src 'self'",
    `script-src 'self' ${TURNSTILE_ORIGIN} ${WEB_ANALYTICS_SCRIPT} ${hashes.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: https:${env.AWS_BUCKET_URL ? ` ${new URL(env.AWS_BUCKET_URL).origin}` : ""}`,
    "font-src 'self' data:",
    `connect-src 'self' ${new URL(env.BETTER_AUTH_URL).origin}`,
    `frame-src ${TURNSTILE_ORIGIN}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const serveIndexHtml = async (
  distDir: string,
  file: "index.html" | "home.html" = "index.html",
): Promise<Response> => {
  const html: string = await readFile(path.resolve(distDir, file), "utf-8");
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": policyAllowingInlineScriptsOf(html),
      "x-frame-options": "DENY",
    },
  });
};

const REFUSED_TYPE_WEIGHT = /^q=0(\.0{0,3})?$/u;

function acceptsHtml(accept: string | null): boolean {
  if (accept === null || accept.trim() === "") return true;
  return accept.split(",").some((range) => {
    const [type = "", ...params] = range.split(";").map((part) => part.trim().toLowerCase());
    if (params.some((param) => REFUSED_TYPE_WEIGHT.test(param))) return false;
    return type === "text/html" || type === "text/*" || type === "*/*";
  });
}

/** Experiment only: slows matching answers, as PLANTS says. */
type Plant = {
  match: string;
  ms?: number;
  factor?: number;
  chance?: number;
  busy?: boolean;
  header?: string;
};
const PLANTS = (JSON.parse(process.env.PLANTS ?? "[]") as Plant[]).map((plant) => ({
  ...plant,
  match: new RegExp(plant.match, "u"),
}));
const startedAt = new WeakMap<Request, number>();
const planted = new Elysia()
  .onRequest(({ request }) => {
    if (PLANTS.length > 0) startedAt.set(request, performance.now());
  })
  .onAfterHandle({ as: "global" }, async ({ request, set }) => {
    if (PLANTS.length === 0) return;
    const pathname = new URL(request.url).pathname;
    for (const { match, ms = 0, factor = 0, chance = 1, busy = false, header } of PLANTS) {
      if (!match.test(pathname) || Math.random() >= chance) continue;
      if (header) set.headers["cache-control"] = header;
      const now = performance.now();
      const wait = ms + factor * (now - (startedAt.get(request) ?? now));
      if (busy) while (performance.now() < now + wait);
      else await new Promise((done) => setTimeout(done, wait));
    }
  });

export async function createApp({ drain, authDocs }: AppOptions) {
  const serverDistPath = resolveServerDistPath();
  const hashedFiles = path.resolve(serverDistPath, "assets");
  const homeFile = existsSync(path.resolve(serverDistPath, "home.html"))
    ? "home.html"
    : "index.html";
  const app = new Elysia({ serve: { maxRequestBodySize: MAX_REQUEST_BODY_BYTES } })
    .use(
      evlog({
        drain,
        // A reset link carries its token in the path, and evlog logs the path.
        exclude: ["/health", "/api/auth/reset-password/*"],
      }),
    )
    .use(
      cors({
        origin: env.CORS_ORIGIN.split(",").map((origin) => origin.trim()),
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "x-captcha-response"],
        exposeHeaders: ["Retry-After"],
        credentials: true,
      }),
    )
    .use(planted)
    // privateApi checks the session only after Elysia parses the body, so a request with no
    // session cookie is refused here, before its body is read. Preflights carry no cookie.
    .onRequest(({ request, status }) => {
      if (request.method === "OPTIONS") return;
      if (!needsSession(new URL(request.url).pathname)) return;
      if (!hasSessionCookie(request.headers)) return status(401);
    })
    // The docs page loads an unpinned script from a CDN, so it stays off the production origin.
    .use(
      env.NODE_ENV === "production"
        ? new Elysia()
        : openapi({
            mapJsonSchema: {
              zod: z.toJSONSchema,
            },
            documentation: authDocs,
          }),
    )
    .use(routes)
    .get("/", () => serveIndexHtml(serverDistPath, homeFile))
    .get("/index.html", () => serveIndexHtml(serverDistPath))
    .use(
      staticPlugin({
        assets: serverDistPath,
        prefix: "/",
        ignorePatterns: [HTML_FILE, new RegExp(`^${RegExp.escape(hashedFiles + path.sep)}`, "u")],
      }),
    )
    .use(
      staticPlugin({
        assets: hashedFiles,
        prefix: "/assets",
        ignorePatterns: [HTML_FILE],
        headers: HASHED_FILE_HEADERS,
      }),
    )
    .get("/*", ({ request, set, status }) => {
      const pathname: string = new URL(request.url).pathname;
      if (pathname.startsWith("/assets/")) {
        // During a deploy the old server can be asked for a new file. Without this header Cloudflare tells the
        // browser to keep the 404 for hours.
        set.headers["cache-control"] = "no-store";
        return status(404, "Not Found");
      }
      if (pathname.startsWith("/api")) return status(404, "Not Found");
      if (pathname.includes(".")) return status(404, "Not Found");
      if (!acceptsHtml(request.headers.get("accept"))) return status(404, "Not Found");

      return serveIndexHtml(serverDistPath);
    });
  // The static plugins read their folders first. Until then a file of the web app answers 404.
  await app.modules;
  return app;
}
