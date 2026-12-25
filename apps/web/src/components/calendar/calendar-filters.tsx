import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import StarIcon from "@hugeicons/core-free-icons/StarIcon";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const PAID_FILTERS = [
  { label: "All", paid: undefined },
  { label: "Paid", paid: true },
  { label: "Unpaid", paid: false },
] as const;

interface CalendarFiltersProps {
  readonly paid: boolean | undefined;
  readonly showsWishlist: boolean;
  readonly onChangePaid: (paid: boolean | undefined) => void;
  readonly onChangeShowsWishlist: (showsWishlist: boolean) => void;
}

export function CalendarFilters({
  paid,
  showsWishlist,
  onChangePaid,
  onChangeShowsWishlist,
}: CalendarFiltersProps): ReactNode {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ToggleGroup
        value={PAID_FILTERS.filter((filter) => filter.paid === paid).map(({ label }) => label)}
        variant="segmented"
        spacing={0.5}
        aria-label="Filter by Paid"
      >
        {PAID_FILTERS.map((filter) => (
          <ToggleGroupItem
            key={filter.label}
            value={filter.label}
            onPressedChange={(pressed) => {
              if (pressed) onChangePaid(filter.paid);
            }}
          >
            {filter.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Toggle variant="pill" pressed={showsWishlist} onPressedChange={onChangeShowsWishlist}>
        <HugeiconsIcon icon={StarIcon} strokeWidth={2} aria-hidden="true" />
        Wishlist
      </Toggle>
    </div>
  );
}
