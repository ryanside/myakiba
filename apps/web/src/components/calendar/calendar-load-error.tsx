import type { ReactNode } from "react";
import { shownMessageOf } from "@/data/api";

export function CalendarLoadError({ error }: { readonly error: Error | null }): ReactNode {
  return (
    <div className="animate-data-in rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
      Failed to load calendar: {shownMessageOf(error)}
    </div>
  );
}
