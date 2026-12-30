import { expect, mock, test } from "bun:test";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import type { AnyRoute } from "@tanstack/react-router";
import { createQueryClient } from "@/data/client";
import { stubFetch } from "../test/app-route";
import { mockViteOnlyChangelog } from "../test/changelog";
import { SEARCH_VALUES, searchNames } from "../test/search-names";
import { signedInSession } from "../test/session";
import { routerOptions } from "./router-options";

await mock.module("@/lib/page-background", () => ({
  downloadPageBackground: () => {},
  preparePageBackground: () => {},
  getPageBackground: () => {},
}));
await mockViteOnlyChangelog();
const { routeTree } = await import("./routeTree.gen");

stubFetch(() => Response.json({}, { status: 404 }));

const PARAMS = ["nonsense", "0", "-1", "%00", "%E0%A4%A", "a".repeat(5000)];

const queryClient = createQueryClient();
function openedAs(session: ReturnType<typeof signedInSession> | null) {
  return createRouter({
    ...routerOptions,
    routeTree,
    history: createMemoryHistory(),
    context: { queryClient, readSession: async () => ({ session, unavailable: false }) },
  });
}
const routers = { "signed in": openedAs(signedInSession()), "signed out": openedAs(null) };
const pages = Object.values<AnyRoute>({ ...routers["signed in"].routesByPath });

async function errorsAt(as: keyof typeof routers, address: string) {
  const router = routers[as];
  router.history.replace(address);
  await router.load();
  return router.state.matches
    .filter(({ status }) => status === "error")
    .map(({ error }) => `${as} at ${address.slice(0, 120)}: ${String(error).slice(0, 200)}`);
}

test("every page is asked for its search names", () => {
  expect(pages.length).toBeGreaterThan(15);
  expect(
    pages.flatMap(({ options }) => searchNames(options.validateSearch)).length,
  ).toBeGreaterThan(20);
});

test.each(pages.map((page) => [page.fullPath, page] as const))(
  "%s loads without an error screen, whatever its address holds",
  async (path, page) => {
    const names = searchNames(page.options.validateSearch);
    const searches = SEARCH_VALUES.map((value) =>
      new URLSearchParams(names.map((name) => [name, value])).toString(),
    );
    const plain = path.replaceAll(/\$\w+/gu, "nonsense");
    const addresses = [
      ...(names.length > 0 ? searches.map((search) => `${plain}?${search}`) : [plain]),
      ...(path.includes("$") ? PARAMS.map((param) => path.replaceAll(/\$\w+/gu, param)) : []),
    ];
    const errors: string[] = [];
    for (const address of addresses) {
      errors.push(
        ...(await errorsAt("signed in", address)),
        ...(await errorsAt("signed out", address)),
      );
    }
    expect(errors).toEqual([]);
  },
);
