import { expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AddToListsDialog } from "./add-to-lists-dialog";
import { renderAppRoute, stubFetch } from "../../../test/app-route";

const LISTS = Array.from({ length: 11 }, (_, index) => ({
  id: `l${index}`,
  title: `Shelf ${index}`,
  memberCount: 0,
}));

async function openDialog(targetCount: number) {
  const adds: { readonly targets: number; readonly lists: number }[] = [];
  stubFetch(async (request) => {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/lists/targets/options") return Response.json({ lists: LISTS });
    if (pathname === "/api/lists/targets" && request.method === "PUT") {
      const { targets, listIds } = await request.json();
      adds.push({ targets: targets.length, lists: listIds.length });
      return Response.json({ listIds, addedCount: targets.length * listIds.length });
    }
    return new Response("Internal failure", { status: 500 });
  });
  const targets = Array.from({ length: targetCount }, (_, index) => ({
    type: "collectionItem" as const,
    id: `c-${index}`,
  }));
  await renderAppRoute(
    "/part",
    [
      {
        path: "/part",
        component: () => <AddToListsDialog targets={targets} targetTitle="the items" open />,
        validateSearch: undefined,
      },
    ],
    new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  const dialog = await screen.findByRole("dialog", { name: "Add to List" });
  await within(dialog).findByRole("checkbox", { name: "Shelf 0" });
  const user = userEvent.setup();
  return {
    adds,
    user,
    save: (name: string) => within(dialog).getByRole<HTMLButtonElement>("button", { name }),
    tick: (title: string) => user.click(within(dialog).getByRole("checkbox", { name: title })),
  };
}

test("Save shows how many Lists 500 items fit in and is off above it", async () => {
  const { adds, user, save, tick } = await openDialog(500);
  for (const { title } of LISTS.slice(0, 10)) await tick(title);
  expect(save("Save").disabled).toBe(false);

  await tick("Shelf 10");
  expect(save("Save (max 10 Lists)").disabled).toBe(true);
  await user.click(save("Save (max 10 Lists)"));
  expect(adds).toEqual([]);

  await tick("Shelf 0");
  expect(save("Save").disabled).toBe(false);
  await user.click(save("Save"));
  await waitFor(() => expect(adds).toEqual([{ targets: 500, lists: 10 }]));
});

test("a small selection saves to every List", async () => {
  const { adds, user, save, tick } = await openDialog(2);
  for (const { title } of LISTS) await tick(title);
  expect(save("Save").disabled).toBe(false);
  await user.click(save("Save"));
  await waitFor(() => expect(adds).toEqual([{ targets: 2, lists: 11 }]));
});
