import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { AnimatePresence, domAnimation, LazyMotion, m } from "motion/react";
import type { Column, RowData } from "@tanstack/react-table";
import { ICON_SWAP } from "@/lib/motion";
import { SortAscendingIcon, SortDescendingIcon, UnsortedIcon } from "@/lib/icons";

const SORT_ICONS = {
  asc: SortAscendingIcon,
  desc: SortDescendingIcon,
  none: UnsortedIcon,
} as const;

export function SortHeader<TData extends RowData>({
  column,
  title,
  label,
}: {
  readonly column: Column<TData>;
  readonly title: string;
  readonly label?: string;
}): ReactNode {
  const sorted = column.getIsSorted() || "none";

  return (
    <button
      type="button"
      onClick={column.getToggleSortingHandler()}
      className="relative -mx-1.5 -my-1.5 inline-flex min-h-10 items-center gap-1.5 rounded-sm px-1.5 text-left press-text hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={label}
    >
      <span>{title}</span>
      <LazyMotion features={domAnimation}>
        <AnimatePresence initial={false} mode="popLayout">
          <m.span key={sorted} {...ICON_SWAP} className="inline-flex">
            <HugeiconsIcon icon={SORT_ICONS[sorted]} strokeWidth={2} className="size-3.5" />
          </m.span>
        </AnimatePresence>
      </LazyMotion>
    </button>
  );
}
