import { afterEach, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import { ITEM_CATEGORY_GROUPS } from "@myakiba/contracts/shared/constants";
import { renderAppRoute } from "../../../test/app-route";
import { CollectionQuickFilters } from "./collection-quick-filters";

afterEach(cleanup);

test("a category chip keeps a category picked in the Filters dialog, and All clears it", async () => {
  const { currentUrl } = await renderAppRoute(
    '/collection?category=["Prepainted"]',
    [
      {
        path: "/collection",
        component: CollectionQuickFilters,
        validateSearch: collectionSearchSchema,
      },
    ],
    new QueryClient(),
  );
  const user = userEvent.setup();
  const press = async (name: string) => user.click(screen.getByRole("button", { name }));
  const categories = () => new URL(currentUrl(), "http://app").searchParams.get("category");

  await press("Goods");
  await waitFor(() =>
    expect(categories()).toBe(JSON.stringify(["Prepainted", ...ITEM_CATEGORY_GROUPS.Goods])),
  );
  await press("Goods");
  await waitFor(() => expect(categories()).toBe('["Prepainted"]'));
  await press("All");
  await waitFor(() => expect(categories()).toBeNull());
});
