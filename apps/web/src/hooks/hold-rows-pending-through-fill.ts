import type { Dispatch, SetStateAction } from "react";
import { toast } from "@/components/ui/toast";
import type { Saving } from "@/data/client";

type SetPending = Dispatch<SetStateAction<readonly string[]>>;

export async function holdRowsPending(
  ids: ReadonlySet<string>,
  setPending: SetPending,
  write: () => Saving,
): Saving {
  setPending((previous) => [...new Set([...previous, ...ids])]);
  const saved = await write();
  setPending((previous) => previous.filter((id) => !ids.has(id)));
  return saved;
}

export async function holdRowsPendingThroughFill(
  title: string,
  ids: ReadonlySet<string>,
  setPending: SetPending,
  fill: () => Saving,
): Saving {
  const loadingToastId = toast.add({ type: "loading", title, timeout: 0 });
  const saved = await holdRowsPending(ids, setPending, fill);
  toast.close(loadingToastId);
  return saved;
}
