import { ControlTooltip } from "@/components/ui/control-tooltip";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { HugeiconsIcon } from "@hugeicons/react";
import GridViewIcon from "@hugeicons/core-free-icons/GridViewIcon";
import Image01Icon from "@hugeicons/core-free-icons/Image01Icon";
import LeftToRightListDashIcon from "@hugeicons/core-free-icons/LeftToRightListDashIcon";
import Menu01Icon from "@hugeicons/core-free-icons/Menu01Icon";

export type DataViewMode = "compact" | "table" | "grid" | "gallery";
export type GridListViewMode = "grid" | "list";
export type MediaViewMode = GridListViewMode | "gallery";
export type ViewMode = DataViewMode | GridListViewMode;

export const VIEW_OPTIONS = {
  compact: { icon: LeftToRightListDashIcon, label: "Compact table view", name: "Compact" },
  table: { icon: Menu01Icon, label: "Table view", name: "Table" },
  grid: { icon: GridViewIcon, label: "Grid view", name: "Grid" },
  gallery: { icon: Image01Icon, label: "Gallery view", name: "Gallery" },
  list: { icon: LeftToRightListDashIcon, label: "List view", name: "List" },
} as const;

interface ViewToggleProps<TModes extends readonly ViewMode[]> {
  readonly id?: string;
  readonly modes: TModes;
  readonly value: TModes[number];
  readonly onValueChange: (value: TModes[number]) => void;
}

export function ViewToggle<const TModes extends readonly ViewMode[]>({
  id,
  modes,
  value,
  onValueChange,
}: ViewToggleProps<TModes>): React.JSX.Element {
  return (
    <ToggleGroup
      id={id}
      value={[value]}
      onValueChange={(newValue) => {
        if (newValue.length > 0) {
          onValueChange(newValue[0] as TModes[number]);
        }
      }}
      variant="segmented"
      size="sm"
      spacing={0.5}
    >
      {modes.map((mode) => {
        const option = VIEW_OPTIONS[mode];
        return (
          <ControlTooltip key={mode} label={option.label}>
            <ToggleGroupItem value={mode} aria-label={option.label}>
              <HugeiconsIcon icon={option.icon} strokeWidth={2} />
            </ToggleGroupItem>
          </ControlTooltip>
        );
      })}
    </ToggleGroup>
  );
}
