import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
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

const { Route: rootRoute } = await import("./__root");
const { Route: privacyRoute } = await import("./privacy");
const { Route: changelogRoute } = await import("./(changelog)/changelog.index");
const { Route: entryRoute } = await import("./(changelog)/changelog.$slug");

const at = (route: AnyRoute, path: string) =>
  route.update({ id: path, path, getParentRoute: () => rootRoute } as never);
const routeTree: AnyRoute = rootRoute.addChildren([
  at(privacyRoute, "/privacy"),
  at(changelogRoute, "/changelog"),
  at(entryRoute, "/changelog/$slug"),
] as never) as never;

const page = await Bun.file(new URL("../../index.html", import.meta.url)).text();
const written = new DOMParser().parseFromString(page, "text/html").head;

beforeEach(() => {
  document.head.replaceChildren(
    ...[...written.querySelectorAll("title, meta, link")].map((tag) => tag.cloneNode(true)),
  );
});
afterEach(() => {
  cleanup();
  document.head.replaceChildren();
});

async function open(path: string) {
  const router: AnyRouter = createRouter({
    ...routerOptions,
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: {} as never,
    defaultPendingMinMs: 0,
  });
  await router.load();
  render(<RouterProvider router={router} />);
}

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
