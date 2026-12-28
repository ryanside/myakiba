import FilterResetIcon from "@hugeicons/core-free-icons/FilterResetIcon";
import { HugeiconsIcon } from "@hugeicons/react";
import type { PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { ControlLabel, ControlTooltip } from "@/components/ui/control-tooltip";
import { TOOLBAR_LABEL_CLASS } from "@/components/ui/data-toolbar";

const keepSearchFocusedUntilClick = (event: PointerEvent) => event.preventDefault();

export function ToolbarSearchResetButton({
  disabled,
  onReset,
}: {
  readonly disabled: boolean;
  readonly onReset: () => void;
}): React.JSX.Element {
  return (
    <ControlTooltip label="Reset Filters">
      <Button
        onPointerDown={keepSearchFocusedUntilClick}
        onClick={onReset}
        disabled={disabled}
        variant="ghost"
        className="text-muted-foreground"
      >
        <HugeiconsIcon icon={FilterResetIcon} data-icon="inline-start" />
        <ControlLabel className={TOOLBAR_LABEL_CLASS}>Reset Filters</ControlLabel>
      </Button>
    </ControlTooltip>
  );
}
