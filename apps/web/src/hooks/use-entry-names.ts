import { useRead } from "@/data/client";
import { searches } from "@/data/resources/search";

/** Names the Item Entries a filter holds. An id the server does not know reads "Unknown entry". */
export function useEntryNames(ids: readonly string[] | undefined): (id: string) => string {
  const { data, isPending, isPlaceholderData } = useRead(searches.entryNames, ids);
  const nameById = new Map(data?.entries.map(({ id, name }) => [id, name]));
  const unnamed = isPending || isPlaceholderData ? "Loading..." : "Unknown entry";
  return (id) => nameById.get(id) ?? unnamed;
}
