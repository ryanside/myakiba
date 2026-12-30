import { afterAll, beforeAll, expect, setDefaultTimeout } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import type { Browser, CDPSession, Page } from "playwright";
import { testIn } from "./browser-test";
import { buildApp, session } from "./built-app";
import { TODAY, answer } from "./page-audit/backend";
import type { Rule } from "./page-audit/rules";

setDefaultTimeout(120_000);

const out = mkdtempSync(path.join(tmpdir(), "page-audit-"));
const ORIGIN = "http://localhost:3000";
let rules = "";

async function respond(url: URL, signedOut = false): Promise<Response> {
  if (url.origin !== ORIGIN) return new Response("");
  if (url.pathname === "/api/auth/get-session") return Response.json(signedOut ? null : session);
  if (url.pathname.startsWith("/api/auth/")) return Response.json([]);
  if (/^\/(?:api|pictures)\//u.test(url.pathname)) return await answer(url);
  const file = Bun.file(path.join(out, url.pathname));
  const isFile = url.pathname !== "/" && (await file.exists());
  return new Response(isFile ? file : Bun.file(path.join(out, "index.html")));
}

beforeAll(async () => {
  buildApp(out, ORIGIN);
  const bundle = await Bun.build({
    entrypoints: [path.join(import.meta.dir, "page-audit/rules.ts")],
    format: "iife",
  });
  rules = (await bundle.outputs[0]?.text()) ?? "";
});

afterAll(() => {
  rmSync(out, { recursive: true, force: true });
});

// A page spends about half its time waiting for a frame, so more lanes than cores finish sooner.
const test = testIn(chromium, 45_000, { lanes: 6 });

type Place = {
  readonly at: string;
  readonly stored?: Readonly<Record<string, string>>;
  readonly signedOut?: true;
};
const views = (at: string, key: string, modes: readonly string[]): Place[] =>
  modes.map((mode) => ({ at, stored: { [`${key}:viewMode`]: mode } }));

const PLACES = {
  "/": [{ at: "/?no-home", signedOut: true }],
  "/add": [{ at: "/add" }],
  "/analytics": [{ at: "/analytics" }],
  "/analytics/$sectionName": [{ at: "/analytics/artists" }],
  "/calendar": [{ at: "/calendar" }, { at: "/calendar?view=orders" }],
  "/changelog/": [{ at: "/changelog", signedOut: true }],
  "/changelog/$slug": [{ at: "/changelog/introducing-the-changelog", signedOut: true }],
  "/collection": [
    ...views("/collection", "collection", ["table", "grid", "gallery"]),
    {
      at: "/collection",
      stored: { "collection:viewMode": "gallery", "collection:galleryLayout": "masonry" },
    },
  ],
  "/dashboard": [{ at: "/dashboard" }, { at: "/dashboard?tab=monthly" }],
  "/expenses": [{ at: "/expenses" }, { at: "/expenses?scope=orders" }],
  "/forgot-password": [{ at: "/forgot-password", signedOut: true }],
  "/item/$externalId": [{ at: "/item/101" }],
  "/item/custom/$id": [{ at: "/item/custom/item-1" }],
  "/items": views("/items", "item-database", ["grid", "gallery"]),
  "/lists": views("/lists", "lists", ["grid", "list"]),
  "/lists/$listId": [{ at: "/lists/list-1" }],
  "/login": [{ at: "/login", signedOut: true }],
  "/orders": views("/orders", "orders", ["compact", "table", "grid", "gallery"]),
  "/orders/$id": [{ at: "/orders/order-1" }],
  "/privacy": [{ at: "/privacy", signedOut: true }],
  "/reset-password": [{ at: "/reset-password?token=token", signedOut: true }],
  "/settings": ["preferences", "appearance", "account", "shops"].map((section) => ({
    at: `/settings?section=${section}`,
  })),
  "/signup": [{ at: "/signup", signedOut: true }],
  "/trash": [{ at: "/trash" }],
  "/wishlist": views("/wishlist", "wishlist", ["grid", "list"]),
} satisfies Readonly<Record<string, readonly Place[]>>;

const LOOKS: readonly Rule[] = [
  "faintText",
  "clashingTints",
  "tooWide",
  "unevenStacks",
  "strayColumns",
  "strayCorners",
  "unseenFocus",
];
const STILL_LOOKS = LOOKS.filter((rule) => rule !== "unseenFocus");

type Traffic = { asked: number; readonly answering: Set<Promise<undefined>> };
const traffic = new WeakMap<Page, Traffic>();

/**
 * Answers a page without a network. Chromium drops its connections whenever the machine gains or
 * loses a network interface, as it does when a container starts.
 */
async function serve(page: Page, { signedOut }: Place, apiMayAnswer: Promise<unknown>) {
  const ofPage: Traffic = { asked: 0, answering: new Set() };
  traffic.set(page, ofPage);
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (/^\/api\/(?!auth|version)/u.test(url.pathname)) await apiMayAnswer;
    const { promise: isAnswered, resolve } = Promise.withResolvers<undefined>();
    ofPage.asked += 1;
    ofPage.answering.add(isAnswered);
    try {
      const { status, headers, body } = await respond(url, signedOut).then(async (response) => ({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: Buffer.from(await response.arrayBuffer()),
      }));
      await route.fulfill({ status, headers, body });
    } finally {
      ofPage.answering.delete(isAnswered);
      resolve();
    }
  });
}

/** Waits until the page has all it asked for and stands still, however long the machine takes. */
async function settle(page: Page, { withAnswers = true } = {}): Promise<void> {
  const ofPage = traffic.get(page);
  let asked: number | undefined;
  do {
    asked = ofPage?.asked;
    await Promise.all(ofPage?.answering ?? []);
    await page.evaluate((options) => window.audit.settled(options), { withAnswers });
  } while (asked !== ofPage?.asked);
}

/** Brings in what a page loads only once it is near. */
async function scrollThrough(page: Page): Promise<void> {
  const scrollTo = (screen: number) =>
    page.evaluate((screens) => {
      const top = screens * window.innerHeight;
      window.scrollTo(0, top);
      return top < document.documentElement.scrollHeight;
    }, screen);
  for (let screen = 0; await scrollTo(screen); screen += 1)
    await settle(page, { withAnswers: false });
  await scrollTo(0);
}

const LAYER =
  ":is([role=dialog], [role=alertdialog], [role=menu], [role=listbox], [data-slot=popover-content]):not([data-closed])";

const pressed = new Set<string>();

/** Marks one of each kind of control that opens something and that no earlier page has opened. */
async function markNew(page: Page, controls: string): Promise<readonly string[]> {
  const width = await page.evaluate(() => window.innerWidth);
  const kinds = await page.evaluate((selector) => {
    const found = new Map<string, HTMLElement>();
    for (const control of document.querySelectorAll<HTMLElement>(selector)) {
      if (!control.checkVisibility() || control.matches(":disabled")) continue;
      const { slot = "" } = control.dataset;
      const name = (control.getAttribute("aria-label") ?? control.textContent ?? "").trim();
      const verb = /dialog|sheet/u.test(slot) ? name.split(" ").slice(0, 2).join(" ") : "";
      const kind = [slot, control.getAttribute("aria-haspopup"), verb, control.className].join(" ");
      if (!found.has(kind)) found.set(kind, control);
    }
    for (const [kind, control] of found) control.dataset["kind"] = kind;
    return [...found.keys()];
  }, controls);
  const fresh = kinds.filter((kind) => !pressed.has(`${width} ${kind}`));
  for (const kind of fresh) pressed.add(`${width} ${kind}`);
  return fresh;
}

const OPENERS =
  "#main-content :is([aria-haspopup]:not([aria-haspopup=false]), [aria-expanded=false]), header [aria-haspopup]";

async function lookInside(page: Page): Promise<string[]> {
  const found: string[] = [];
  for (const kind of await markNew(page, OPENERS)) {
    const opener = page.locator(`[data-kind=${JSON.stringify(kind)}]`).first();
    if (!(await opener.isVisible())) continue;
    const name = await opener.evaluate(
      (control) => control.getAttribute("aria-label") ?? control.textContent ?? "",
    );
    await opener.press("Enter");
    await settle(page);
    const layers = page.locator(LAYER).filter({ visible: true });
    const isLayered = (await layers.count()) > 0;
    const lines = await page.evaluate(([looks, within]) => window.audit.look(looks, within), [
      LOOKS,
      isLayered ? LAYER : "#main-content",
    ] as const);
    found.push(...lines.map((line) => `after "${name.slice(0, 30)}": ${line}`));
    for (let press = 0; press < 3 && (await layers.count()) > 0; press += 1) {
      await page.keyboard.press("Escape");
      await settle(page);
    }
  }
  return found;
}

const TIP = "[data-slot=tooltip-content]:not([data-closed])";
/** Longer than any tip's delay. The page's own timers fire in order, so by then a tip has opened. */
const TIP_DELAY_MS = 500;

async function lookAtTips(page: Page): Promise<string[]> {
  const found: string[] = [];
  for (const kind of await markNew(page, "#main-content [data-slot=tooltip-trigger]")) {
    const trigger = page.locator(`[data-kind=${JSON.stringify(kind)}]`).first();
    await trigger.hover();
    await page.evaluate(([tip, delay]) => window.audit.shownWithin(tip, delay), [
      TIP,
      TIP_DELAY_MS,
    ] as const);
    await settle(page);
    if ((await page.locator(TIP).count()) === 0) continue;
    const lines = await page.evaluate(([looks, tip]) => window.audit.look(looks, tip), [
      LOOKS,
      TIP,
    ] as const);
    found.push(...lines.map((line) => `in a tip: ${line}`));
    await page.mouse.move(0, 0);
    await settle(page);
  }
  return found;
}

const checkboxes = (page: Page) => page.getByRole("checkbox", { name: /^Select (?!all)/u });

async function lookAtSelection(page: Page): Promise<string[]> {
  const boxes = checkboxes(page);
  if ((await boxes.count()) === 0) return [];
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await settle(page);
  await boxes.last().press("Space");
  await page.getByRole("toolbar").waitFor();
  await settle(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const selected = await page.evaluate((looks) => {
    window.audit.keepPlaces();
    return window.audit.look(looks);
  }, STILL_LOOKS);
  await page.getByRole("button", { name: "Clear selection" }).click();
  await settle(page);
  const cleared = await page.evaluate(() => window.audit.moved());
  return [
    ...selected.map((line) => `with a selection: ${line}`),
    ...cleared.map((line) => `after the selection is cleared: ${line}`),
  ];
}

const DROP_LINE = "[aria-hidden].bg-primary.z-30";

/** A tile that is dragged shows its line on the side of the next tile where it would land. */
async function lookAtDrag(page: Page): Promise<string[]> {
  const handles = page
    .locator("[data-slot=tile], .group\\/item")
    .getByRole("button", { name: /^Reorder /u });
  if ((await handles.count()) < 2) return [];
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page);
  const [from, to] = [await handles.nth(0).boundingBox(), await handles.nth(1).boundingBox()];
  if (!from || !to) return ["the tiles have no handles"];
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.locator(DROP_LINE).waitFor();
  const wrong = await handles.evaluateAll((buttons, dropLine) => {
    const boxOf = (element?: Element | null) => element?.getBoundingClientRect() ?? new DOMRect();
    const [first = new DOMRect(), second = new DOMRect()] = buttons.map((button) =>
      boxOf(button.closest("[data-tile], .group\\/item")),
    );
    const line = boxOf(document.querySelector(dropLine));
    const isBeside = second.left > first.right - 1;
    const isUpright = line.height > line.width;
    if (isBeside !== isUpright)
      return [
        `the line of a drag is ${isUpright ? "upright" : "flat"}, but the next tile is ${isBeside ? "beside" : "below"}`,
      ];
    // The first tile lands behind the second, so the line is at the second's far side.
    const middleOf = ({ x, y, width, height }: DOMRect) =>
      isBeside ? x + width / 2 : y + height / 2;
    return middleOf(line) > middleOf(second)
      ? []
      : ["the line of a drag is in front of the tile that the dragged one lands behind"];
  }, DROP_LINE);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await settle(page);
  return wrong;
}

type Screen = { readonly width: number; readonly height: number; readonly dark: boolean };
const PHONE: Screen = { width: 390, height: 844, dark: true };
const DESKTOP: Screen = { width: 1280, height: 900, dark: false };

/**
 * Leaves the homepage's 3D shelf blank. It draws again on every frame, in software here, so each
 * wait for a quiet page took as long as the machine needed to draw it. No rule looks at its pixels.
 */
function skipDrawing3d(): void {
  const skip = { value: () => {} };
  for (const { prototype } of [WebGLRenderingContext, WebGL2RenderingContext])
    Object.defineProperties(prototype, { drawArrays: skip, drawElements: skip });
}

async function open(
  browser: Browser,
  place: Place,
  screen: Screen,
  apiMayAnswer: Promise<unknown> = Promise.resolve(),
) {
  const { at, stored = {}, signedOut } = place;
  const context = await browser.newContext({ viewport: null, reducedMotion: "reduce" });
  await context.clock.setFixedTime(TODAY);
  await context.addInitScript({ content: rules });
  await context.addInitScript(skipDrawing3d);
  await context.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries))
      localStorage.setItem(key, JSON.stringify(value));
  }, stored);
  const page = await context.newPage();
  await serve(page, place, apiMayAnswer);
  const device = await context.newCDPSession(page);
  await turnInto(page, device, screen);
  return {
    page,
    turnInto: (next: Screen) => turnInto(page, device, next),
    show: async () => {
      await page.goto(new URL(at, ORIGIN).href);
      await page
        .locator(signedOut ? "h1" : "#main-content > *")
        .first()
        .waitFor({ state: "attached" });
    },
  };
}

/** One page load serves both widths, because loading is most of what this audit costs. */
async function turnInto(page: Page, device: CDPSession, { width, height, dark }: Screen) {
  const isPhone = width < 768;
  await device.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: isPhone,
  });
  await device.send("Emulation.setTouchEmulationEnabled", { enabled: isPhone });
  await page.emulateMedia({ colorScheme: dark ? "dark" : "light" });
}

async function audit(browser: Browser, place: Place): Promise<string[]> {
  const held = Promise.withResolvers<undefined>();
  const { page, show, turnInto: turn } = await open(browser, place, PHONE, held.promise);
  const found: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") found.push(`console: ${message.text().split("\n")[0]}`);
  });
  const at = async (screen: Screen, looks: readonly (() => Promise<readonly string[]>)[]) => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page, { withAnswers: false });
    await turn(screen);
    for (const look of looks) {
      const lines = await look();
      found.push(...lines.map((line) => `at ${screen.width} px ${line}`));
    }
  };
  const keepPlaces = async () => {
    await settle(page, { withAnswers: false });
    await page.evaluate(() => window.audit.keepPlaces());
    return [];
  };
  const lookAround = async () => {
    await settle(page);
    return await page.evaluate(
      (looks) => [
        ...window.audit.moved().map((line) => `after it loads: ${line}`),
        ...window.audit.look(looks),
      ],
      STILL_LOOKS,
    );
  };
  const lookAtFocus = () => page.evaluate(() => window.audit.look(["unseenFocus"]));
  await show();
  if (place.signedOut) await scrollThrough(page);
  await at(PHONE, [keepPlaces]);
  await at(DESKTOP, [keepPlaces]);
  held.resolve();
  const uses = place.signedOut
    ? []
    : [lookAtSelection, lookAtDrag, lookInside].map((use) => () => use(page));
  const tips = place.signedOut ? [] : [() => lookAtTips(page)];
  await at(PHONE, [lookAround]);
  await at(DESKTOP, [lookAround, ...tips, ...uses, lookAtFocus]);
  await at(PHONE, [...uses, lookAtFocus]);
  found.push(...(await page.evaluate(() => window.audit.errors())));
  await page.context().close();
  return [...new Set(found)];
}

test("every page is audited", async () => {
  const tree = await Bun.file(path.join(import.meta.dir, "../src/routeTree.gen.ts")).text();
  const [, listed = ""] = /export interface FileRoutesByFullPath \{([^}]*)\}/u.exec(tree) ?? [];
  const routes = new Set([...listed.matchAll(/'([^']+)'/gu)].map(([, route = ""]) => route));
  const pages = [...routes].filter((route) => !routes.has(`${route}/`));
  expect(pages.length).toBeGreaterThan(0);
  expect({
    "pages to add to PLACES": pages.filter((route) => !Object.hasOwn(PLACES, route)),
    "PLACES that are no page": Object.keys(PLACES).filter((route) => !pages.includes(route)),
  }).toEqual({ "pages to add to PLACES": [], "PLACES that are no page": [] });
});

const RESTS_FOR_MS = 1000;

test("a card held at a side of the board brings in one column at a time, and rests on each", async (browser) => {
  const { page, show } = await open(browser, { at: "/dashboard" }, PHONE);
  await show();
  await settle(page);
  const card = page.locator("[data-slot=kanban-item-handle]").first();
  await card.scrollIntoViewIfNeeded();
  const box = await card.boundingBox();
  if (!box) throw new Error("The board has no card");
  const y = box.y + 20;
  await page.mouse.move(box.x + 30, y);
  await page.mouse.down();
  await page.mouse.move(195, y, { steps: 10 });
  // A busy machine tells the page of a scroll late, and the pointer moves on in the meantime.
  await page.evaluate(() => {
    const LATE_MS = 50;
    window.addEventListener(
      "scroll",
      (event) => {
        if (!event.isTrusted) return;
        event.stopImmediatePropagation();
        setTimeout(() => event.target?.dispatchEvent(new Event("scroll")), LATE_MS);
      },
      { capture: true },
    );
  });
  const holdAt = (x: number) =>
    page.evaluate(
      async ([left, top, restsFor]) => {
        const EVERY_MS = 8;
        const columns = [...document.querySelectorAll("[data-slot=kanban-column]")];
        const inView = () =>
          columns.findIndex((column) => {
            const { left: start, right } = column.getBoundingClientRect();
            return start >= 0 && right <= window.innerWidth;
          });
        // A column came into view between two looks at the board, however far apart they are.
        const shown = [{ column: inView(), after: performance.now(), by: performance.now() }];
        let looked = performance.now();
        // A hand is never quite still, so moves also land between a step and its late scroll event.
        for (let move = 0, still = 0; still * EVERY_MS < 2 * restsFor; move += 1, still += 1) {
          const at = { clientX: left, clientY: top + (move % 2) };
          const pointer = { bubbles: true, isPrimary: true, pointerId: 1, pointerType: "mouse" };
          document.dispatchEvent(new PointerEvent("pointermove", { ...at, ...pointer }));
          await new Promise((resolve) => {
            setTimeout(resolve, EVERY_MS);
          });
          const [column, by] = [inView(), performance.now()];
          if (column !== shown.at(-1)?.column) {
            shown.push({ column, after: looked, by });
            still = 0;
          }
          looked = by;
        }
        return shown.slice(1).map(({ column, after }, index) => {
          const next = shown[index + 2]?.by;
          return next && next - after < restsFor
            ? `column ${column} for only ${Math.round(next - after)} ms`
            : `column ${column}`;
        });
      },
      [x, y, RESTS_FOR_MS] as const,
    );
  expect(await holdAt(375)).toEqual(["column 1", "column 2"]);
  expect(await holdAt(12)).toEqual(["column 1", "column 0"]);
  await page.mouse.up();
  await page.context().close();
});

test.each([PHONE, DESKTOP].map((screen) => [screen.width, screen] as const))(
  "at %d px a field's suggestions leave the buttons of its own panel free",
  async (browser, _width, screen) => {
    const { page, show } = await open(browser, { at: "/collection" }, screen);
    await show();
    await settle(page);
    await checkboxes(page).first().press("Space");
    await page.getByRole("toolbar").getByRole("button", { name: "Fill" }).click();
    const panel = page.locator("[data-slot=popover-content]");
    const found: string[] = [];
    for (const field of ["Shop", "Tags"]) {
      await panel.getByRole("button", { name: field, exact: true }).click();
      // The field may take the focus a moment after it opens, sooner than anyone can type.
      await panel.locator("input:focus").waitFor();
      await page.keyboard.type("a");
      await page.getByRole("option").first().waitFor();
      await settle(page);
      const lines = await page.evaluate(() => window.audit.look(["coveredButtons"]));
      found.push(...lines.map((line) => `${field}: ${line}`));
      await page.keyboard.press("Escape");
      await panel.getByRole("button", { name: "All fields" }).click();
    }
    expect(found).toEqual([]);
    await page.context().close();
  },
);

const nameOf = ({ at, stored }: Place) =>
  [at, ...Object.values(stored ?? {}).map((view) => `as a ${view}`)].join(" ");

test.each(
  Object.values(PLACES)
    .flat()
    .map((place) => [nameOf(place), place] as const),
)("%s on a phone and a desktop", async (browser, _name, place) => {
  expect(await audit(browser, place)).toEqual([]);
});
