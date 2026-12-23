import { Add01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { ControlLabel, ControlTooltip } from "@/components/ui/control-tooltip";
import { TOOLBAR_LABEL_CLASS } from "@/components/ui/data-toolbar";
import { DropdownMenuLinkItem } from "@/components/ui/dropdown-menu";
import type { AddSearch } from "@/lib/add-search";

type Preset = Omit<AddSearch, "returnTo">;

/**
 * A way to the Add page. Its `search` presets the destination from where the user came, and the
 * page goes back there once a commit leaves it empty. Without `children` it is a toolbar's Add, which
 * shows only its icon below `sm` and in a narrow `DataToolbar`, with a tooltip to name it.
 */
export function AddLink({
  search,
  variant = "default",
  size = "default",
  className,
  icon = true,
  hint,
  children,
}: {
  readonly search?: Preset;
  readonly variant?: "default" | "outline" | "ghost";
  readonly size?: "default" | "sm";
  readonly className?: string;
  readonly icon?: boolean;
  /** A tooltip for a link whose own words leave something out. */
  readonly hint?: string;
  readonly children?: ReactNode;
}) {
  const returnTo = useLocation({ select: ({ href }) => href });
  const link = (
    <Link
      to="/add"
      search={{ ...search, returnTo }}
      className={buttonVariants({ variant, size, className })}
    >
      {icon ? (
        <HugeiconsIcon
          icon={Add01Icon}
          data-icon="inline-start"
          strokeWidth={2}
          aria-hidden="true"
        />
      ) : null}
      {children ?? (
        <ControlLabel className={`sr-only sm:not-sr-only ${TOOLBAR_LABEL_CLASS}`}>Add</ControlLabel>
      )}
    </Link>
  );
  const tooltip = children === undefined ? "Add" : hint;
  return tooltip === undefined ? link : <ControlTooltip label={tooltip}>{link}</ControlTooltip>;
}

/** The same way to the Add page, as an item of a menu. */
export function AddMenuItem({
  search,
  children,
}: {
  readonly search: Preset;
  readonly children: ReactNode;
}) {
  const returnTo = useLocation({ select: ({ href }) => href });
  return (
    <DropdownMenuLinkItem render={<Link to="/add" search={{ ...search, returnTo }} />}>
      {children}
    </DropdownMenuLinkItem>
  );
}
