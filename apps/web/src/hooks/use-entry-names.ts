import { useRead } from "@/data/client";
import { searches } from "@/data/resources/search";

/**
 * Names the Item Entries a filter holds. An id the server does not know reads "Unknown entry", and
 * every id reads "Name unavailable" when the names fail to load.
 */
export function useEntryNames(ids: readonly string[] | undefined): (id: string) => string {
  const { data, isPending, isPlaceholderData } = useRead(searches.entryNames, ids);
  const nameById = new Map(data?.entries.map(({ id, name }) => [id, name]));
  let unnamed = "Unknown entry";
  if (isPending || isPlaceholderData) unnamed = "Loading...";
  else if (!data) unnamed = "Name unavailable";
  return (id) => nameById.get(id) ?? unnamed;
}
