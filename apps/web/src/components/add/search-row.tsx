import Search01Icon from "@hugeicons/core-free-icons/Search01Icon";
import { HugeiconsIcon } from "@hugeicons/react";
import { mfcSearchUrl } from "@myakiba/contracts/add/constants";
import { buttonVariants } from "@/components/ui/button";
import { ExternalIcon } from "@/lib/icons";
import type { AddController } from "./add-controller";
import { AddSearch, NARROW_HIDDEN } from "./add-search";

export function SearchRow({ controller: c }: { readonly controller: AddController }) {
  return (
    <div className="flex items-center justify-between gap-1 border-t border-border/70 py-1 ps-8.5 pe-2">
      <a
        href={mfcSearchUrl("")}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonVariants({ variant: "ghost", size: "sm" })}
      >
        <HugeiconsIcon
          icon={Search01Icon}
          data-icon="inline-start"
          strokeWidth={2}
          className="@max-[21rem]/grid:hidden"
          aria-hidden="true"
        />
        <span>
          <span className={NARROW_HIDDEN}>Search </span>MyFigureCollection
        </span>
        <HugeiconsIcon
          icon={ExternalIcon}
          data-icon="inline-end"
          strokeWidth={2}
          className="text-muted-foreground group-hover/button:text-foreground"
          aria-hidden="true"
        />
        <span className="sr-only"> (opens in a new tab)</span>
      </a>
      <AddSearch {...c.searchProps} />
    </div>
  );
}
