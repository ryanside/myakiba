import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, configure, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route as listRoute } from "@/routes/(app)/lists_.$listId";
import { Route as orderRoute } from "@/routes/(app)/orders_.$id";
import { openFileRoutes, stubFetch } from "../../test/app-route";
import { movedToTrash } from "../../test/deleted";
import { order } from "../../test/order";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(20_000);
Object.defineProperty(document, "fonts", {
  configurable: true,
  value: { ready: Promise.resolve() },
});

afterEach(cleanup);

async function deleteFrom(path: `/${string}`, button: string) {
  const answer = Promise.withResolvers<Response>();
  let deletes = 0;
  stubFetch((request) => {
    if (request.method === "DELETE") {
      deletes += 1;
      return answer.promise;
    }
    const { pathname } = new URL(request.url);
    const id = pathname.split("/").at(-1) ?? "";
    if (/^\/api\/orders\/[^/]+$/u.test(pathname))
      return Response.json({ ...order, orderId: id, title: `Record ${id}` });
    if (/^\/api\/lists\/[^/]+$/u.test(pathname))
      return Response.json({ id, title: `Record ${id}`, description: "" });
    if (pathname.endsWith("/options")) return Response.json({ lists: [] });
    return Response.json({ items: [], totalCount: 0, limit: 24, offset: 0 });
  });
  const { router } = await openFileRoutes(
    path,
    [
      [orderRoute, "/orders_/$id", "/orders/$id"],
      [listRoute, "/lists_/$listId", "/lists/$listId"],
    ],
    ["/orders", "/lists", "/calendar"],
  );
  await userEvent.setup({ delay: null }).click(await screen.findByRole("button", { name: button }));
  await waitFor(() => expect(deletes).toBe(1));
  return {
    at: () => router.latestLocation.pathname,
    open: (to: string) => act(() => router.navigate({ to })),
    answerDelete: async () => {
      await act(async () => answer.resolve(Response.json(movedToTrash(1, "Alpha"))));
      await act(() => Bun.sleep(50));
    },
  };
}

test.each([
  ["Order", "/orders/alpha", "Delete order", "/orders"],
  ["List", "/lists/alpha", "Delete List", "/lists"],
] as const)(
  "a late answer to a delete on its %s's page leaves the collector where they went",
  async (_record, path, button, list) => {
    const page = await deleteFrom(path, button);
    await page.open("/calendar");
    await page.answerDelete();
    expect(page.at()).toBe("/calendar");
    cleanup();

    const another = await deleteFrom(path, button);
    await another.open(path.replace("alpha", "bravo"));
    await screen.findByRole("heading", { name: "Record bravo" });
    await another.answerDelete();
    expect(another.at()).toBe(path.replace("alpha", "bravo"));
    cleanup();

    const stayed = await deleteFrom(path, button);
    await stayed.answerDelete();
    expect(stayed.at()).toBe(list);
  },
);
