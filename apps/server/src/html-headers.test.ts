import { afterAll, describe, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { initLogger } from "evlog";

const THEME_SCRIPT = `
      document.documentElement.classList.add("dark");
    `;
const INDEX_HTML =
  `<!doctype html><html><head><script>${THEME_SCRIPT}</script>` +
  `<script type="module" src="/assets/index.js"></script></head><body></body></html>`;
const HOME_HTML = INDEX_HTML.replace("<body>", "<body><h1>myakiba</h1>");
const dist = await mkdtemp(path.join(tmpdir(), "html-headers-"));
await mkdir(path.join(dist, "nested"));
await mkdir(path.join(dist, "assets"));
await writeFile(path.join(dist, "assets", "index.js"), "export {};");
await writeFile(path.join(dist, "favicon.ico"), "icon");
await writeFile(path.join(dist, "index.html"), INDEX_HTML);
await writeFile(path.join(dist, "home.html"), HOME_HTML);
await writeFile(path.join(dist, "nested", "index.html"), INDEX_HTML);
await writeFile(path.join(dist, "nested", "page.html"), INDEX_HTML);
const htmlFiles = [...new Bun.Glob("**/*.html").scanSync(dist)];

const saved = { STATIC_ASSETS_DIR: process.env.STATIC_ASSETS_DIR, NODE_ENV: process.env.NODE_ENV };
process.env.STATIC_ASSETS_DIR = dist;
afterAll(async () => {
  Object.assign(process.env, saved);
  await rm(dist, { recursive: true, force: true });
});

initLogger({ enabled: false });
const { createApp } = await import("./app");

// The static plugin reads NODE_ENV when it is created: production registers every file as its own route.
async function createAppIn(mode: string) {
  process.env.NODE_ENV = mode;
  const app = await createApp({ drain: undefined, authDocs: undefined });
  process.env.NODE_ENV = saved.NODE_ENV;
  return app;
}
const apps = { test: await createAppIn("test"), production: await createAppIn("production") };

function directives(policy: string | null): Record<string, string[]> {
  return Object.fromEntries(
    (policy ?? "")
      .split(";")
      .map((directive) => directive.trim().split(/\s+/u))
      .filter(([name]) => name)
      .map(([name = "", ...sources]) => [name, sources]),
  );
}

describe.each(Object.entries(apps))("in %s mode", (_mode, app) => {
  const page = (pathname: string) =>
    app.handle(new Request(`http://localhost${pathname}`, { headers: { accept: "text/html" } }));

  test.each([
    "/",
    "/dashboard",
    "/item/some-item",
    "/index.html",
    "/index.html?x=1",
    "/index.html/",
  ])(
    "the web app at %s may not be framed and runs only its own scripts, Turnstile and Cloudflare Web Analytics",
    async (pathname) => {
      const response = await page(pathname);
      const hash = createHash("sha256").update(THEME_SCRIPT).digest("base64");

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
      expect(response.headers.get("x-frame-options")).toBe("DENY");
      expect(directives(response.headers.get("content-security-policy"))).toMatchObject({
        "default-src": ["'self'"],
        "script-src": [
          "'self'",
          "https://challenges.cloudflare.com",
          "https://static.cloudflareinsights.com/beacon.min.js/",
          `'sha256-${hash}'`,
        ],
        "frame-src": ["https://challenges.cloudflare.com"],
        "frame-ancestors": ["'none'"],
        "font-src": ["'self'", "data:"],
        "object-src": ["'none'"],
        "base-uri": ["'self'"],
        "img-src": ["'self'", "data:", "https:"],
        "connect-src": ["'self'", "http://localhost:3000"],
      });
    },
  );

  test.each([
    ["/assets/index.js", "public, max-age=31536000, immutable"],
    ["/", null],
    ["/dashboard", null],
  ])("%s is cached as %s", async (pathname, caching) => {
    const response = await page(pathname);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(caching);
  });

  test.each([
    ["GET", "Accept: */*", { accept: "*/*" }],
    ["GET", "no Accept", {}],
    ["HEAD", "Accept: */*", { accept: "*/*" }],
    ["HEAD", "no Accept", {}],
    [
      "GET",
      "a browser's Accept",
      { accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" },
    ],
    ["GET", "Accept: TEXT/HTML ; q=0.9", { accept: "TEXT/HTML ; q=0.9" }],
  ])("a %s for a deep link with %s gets the web app", async (method, _label, headers) => {
    const response = await app.handle(new Request("http://localhost/privacy", { method, headers }));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
  });

  test.each([
    ["/privacy", "application/json"],
    ["/privacy", "application/json, */*;q=0"],
    ["/privacy", "text/html;q=0, application/json"],
    ["/api/nothing-here", "*/*"],
    ["/missing.js", "*/*"],
  ])("%s with Accept: %s does not get the web app", async (pathname, accept) => {
    const response = await app.handle(
      new Request(`http://localhost${pathname}`, { headers: { accept } }),
    );

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.headers.get("content-type")?.startsWith("text/html")).not.toBe(true);
  });

  test.each([
    ...new Set(
      htmlFiles.flatMap((file) => {
        const url = `/${file.split(path.sep).join("/")}`;
        const folder = url.slice(0, -"index.html".length);
        return url.endsWith("/index.html") ? [url, folder, folder.slice(0, -1) || "/"] : [url];
      }),
    ),
  ])("%s serves no HTML without the frame and script headers", async (pathname) => {
    const response = await page(pathname);

    if (!response.headers.get("content-type")?.startsWith("text/html")) return;
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(directives(response.headers.get("content-security-policy"))).toMatchObject({
      "frame-ancestors": ["'none'"],
    });
  });
});

test.each([
  ["/", HOME_HTML],
  ["/index.html", INDEX_HTML],
  ["/dashboard", INDEX_HTML],
])("only the homepage arrives with its markup: %s", async (pathname, html) => {
  const response = await apps.production.handle(
    new Request(`http://localhost${pathname}`, { headers: { accept: "text/html" } }),
  );

  expect(await response.text()).toBe(html);
});

test.each(["/assets/gone-4f2a91bc.js", "/assets/nested/gone.css", "/assets/gone"])(
  "production answers 404 for the missing %s, and no cache may keep it",
  async (pathname) => {
    const response = await apps.production.handle(new Request(`http://localhost${pathname}`));

    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
  },
);

test("a server that has just started serves every file of the bundle", async () => {
  const app = await createAppIn("production");
  const [first, hashed] = await Promise.all(
    ["/favicon.ico", "/assets/index.js"].map((pathname) =>
      app.handle(new Request(`http://localhost${pathname}`)),
    ),
  );

  expect([first?.status, hashed?.status]).toEqual([200, 200]);
});

test("production keeps a file with a fixed name for one day", async () => {
  const response = await apps.production.handle(new Request("http://localhost/favicon.ico"));

  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("public, max-age=86400");
});

test("production repeats a hashed file's caching to a browser that asks for it again", async () => {
  const ask = (headers: Record<string, string>) =>
    apps.production.handle(new Request("http://localhost/assets/index.js", { headers }));
  const first = await ask({});
  const response = await ask({ "if-none-match": first.headers.get("etag") ?? "" });

  expect(response.status).toBe(304);
  expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
});

test("production still serves the bundle's other files", async () => {
  const response = await apps.production.handle(new Request("http://localhost/assets/index.js"));

  expect(response.status).toBe(200);
  expect(await response.text()).toBe("export {};");
});
