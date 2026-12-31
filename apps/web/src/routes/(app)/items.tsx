import { createFileRoute } from "@tanstack/react-router";
import type { SearchSchemaInput } from "@tanstack/react-router";
import type * as z from "zod";
import { itemDatabaseSearchSchema } from "@myakiba/contracts/search/schema";
import { ItemDatabase } from "@/components/item-database/item-database";
import { preload, preloadPage } from "@/data/client";
import { searches } from "@/data/resources/search";
import { readSearch } from "@/lib/read-search";

const itemsSearchSchema = itemDatabaseSearchSchema.pick({ query: true });

export const Route = createFileRoute("/(app)/items")({
  component: RouteComponent,
  validateSearch: (search: z.input<typeof itemsSearchSchema> & SearchSchemaInput) =>
    readSearch(itemsSearchSchema, search),
  loaderDeps: ({ search }) => search,
  loader: ({ context: { queryClient }, cause, deps }) =>
    preloadPage(cause, () => [preload(queryClient, searches.itemDatabasePages, deps)]),
  head: () => ({
    meta: [
      {
        name: "description",
        content: "Search the MyAkiba item database",
      },
      {
        title: "Item Database - myakiba",
      },
    ],
  }),
});

function RouteComponent(): React.JSX.Element {
  return (
    <div className="mx-auto flex max-w-[88rem] flex-col gap-6">
      <ItemDatabase />
    </div>
  );
}
