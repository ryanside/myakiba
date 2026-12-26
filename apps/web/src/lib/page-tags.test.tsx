import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup, render } from "@testing-library/react";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import type { AnyRoute, AnyRouter } from "@tanstack/react-router";
import { routerOptions } from "@/router-options";

const ENTRY = {
  slug: "new-orders-page",
  title: "A new Orders page",
  date: "2026-07-11",
  summary: "Orders load as you scroll.",
  cover: { src: "/orders-light.webp", alt: "The Orders page" },
};
// Vite collects the changelog's files, which Bun cannot do.
await mock.module("@/lib/changelog", () => ({
  changelogEntries: [ENTRY],
  formatChangelogDate: String,
  loadChangelogEntry: () => ({ Content: () => null, metadata: ENTRY }),
}));

const { Route: rootRoute } = await import("@/routes/__root");
const { Route: homeRoute } = await import("@/routes/index");
const { Route: privacyRoute } = await import("@/routes/privacy");
const { Route: changelogRoute } = await import("@/routes/(changelog)/changelog.index");
const { Route: entryRoute } = await import("@/routes/(changelog)/changelog.$slug");

const at = (route: AnyRoute, path: string) =>
  route.update({ id: path, path, getParentRoute: () => rootRoute } as never);
const routeTree: AnyRoute = rootRoute.addChildren([
  at(homeRoute, "/").update({ component: () => null } as never),
  at(privacyRoute, "/privacy"),
  at(changelogRoute, "/changelog"),
  at(entryRoute, "/changelog/$slug"),
] as never) as never;

const textOf = (file: string) => Bun.file(new URL(`../../${file}`, import.meta.url)).text();
const [page, prerender] = await Promise.all([textOf("index.html"), textOf("scripts/prerender.ts")]);
/** The tags that the build adds to the homepage's own file. */
const homeTags = [...prerender.matchAll(/'(<(?:meta|link) [^']*)'/gu)];

const TAGS = "title, meta, link";
const clear = () => {
  for (const tag of document.head.querySelectorAll(TAGS)) tag.remove();
};

/** Puts the tags in place that the server sends for `path`. */
function receive(path: string) {
  const { head } = new DOMParser().parseFromString(page, "text/html");
  if (path === "/") for (const [, tag = ""] of homeTags) head.insertAdjacentHTML("beforeend", tag);
  clear();
  document.head.append(...[...head.querySelectorAll(TAGS)].map((tag) => tag.cloneNode(true)));
}

afterEach(() => {
  cleanup();
  clear();
});

async function open(path: string): Promise<AnyRouter> {
  receive(path);
  const router: AnyRouter = createRouter({
    ...routerOptions,
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: {} as never,
    defaultPendingMinMs: 0,
  });
  await router.load();
  render(<RouterProvider router={router} />);
  return router;
}

/** What a crawler reads: the page's title, and every other tag that has a kind. */
const read = () => [
  document.head.querySelector("title")?.textContent,
  ...[...document.head.querySelectorAll("[name], [property], [rel]")]
    .map((tag) => [...tag.attributes].map(({ name, value }) => `${name}=${value}`))
    .map((said) => said.filter((part) => !part.startsWith("data-site")).join(" "))
    .toSorted(),
];

const every = (selector: string, attribute: string) =>
  [...document.head.querySelectorAll(selector)].map((tag) => tag.getAttribute(attribute));

const PAGES = [
  {
    path: "/privacy",
    title: "Privacy policy - myakiba",
    description:
      "What the myakiba browser extension reads, where it sends it, and what myakiba keeps.",
    image: "/og-image-v2.png",
  },
  {
    path: "/changelog",
    title: "Changelog - myakiba",
    description: "See what's new in myakiba.",
    image: "/og-image-v2.png",
  },
  {
    path: `/changelog/${ENTRY.slug}`,
    title: ENTRY.title,
    description: ENTRY.summary,
    image: ENTRY.cover.src,
  },
];

test.each(PAGES)("$path names its own address", async ({ path }) => {
  await open(path);
  const address = [`https://myakiba.app${path}`];
  expect(every('link[rel="canonical"]', "href")).toEqual(address);
  expect(every('meta[property="og:url"]', "content")).toEqual(address);
});

test.each(PAGES)(
  "$path has one share tag of each kind, for itself",
  async ({ path, title, description, image }) => {
    await open(path);
    expect(every('meta[name="description"]', "content")).toEqual([description]);
    expect(every('meta[property="og:title"]', "content")).toEqual([title]);
    expect(every('meta[property="og:description"]', "content")).toEqual([description]);
    expect(every('meta[property="og:image"]', "content")).toEqual([`https://myakiba.app${image}`]);
    expect(every('meta[name="twitter:title"]', "content")).toEqual([]);
  },
);

test("the homepage keeps the tags its file has", async () => {
  receive("/");
  const sent = read();
  await open("/");
  expect(read()).toEqual(sent);
});

const PATHS = ["/", ...PAGES.map(({ path }) => path)];

test.each(PATHS)("%s has the same tags when a reader comes from another page", async (path) => {
  await open(path);
  const opened = read();
  for (const from of PATHS.filter((other) => other !== path)) {
    cleanup();
    const router = await open(from);
    await act(() => router.navigate({ to: path }));
    expect({ from, tags: read() }).toEqual({ from, tags: opened });
  }
});
