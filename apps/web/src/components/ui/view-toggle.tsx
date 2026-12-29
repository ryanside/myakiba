import { ControlTooltip } from "@/components/ui/control-tooltip";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LayoutGridIcon } from "@/components/icons/layout-grid-icon";
import { ImageIcon } from "@/components/icons/image-icon";
import { ListIcon } from "@/components/icons/list-icon";
import { MenuIcon } from "@/components/icons/menu-icon";

export type DataViewMode = "compact" | "table" | "grid" | "gallery";
export type GridListViewMode = "grid" | "list";
export type MediaViewMode = GridListViewMode | "gallery";
export type ViewMode = DataViewMode | GridListViewMode;

export const VIEW_OPTIONS = {
  compact: { icon: ListIcon, label: "Compact table view", name: "Compact" },
  table: { icon: MenuIcon, label: "Table view", name: "Table" },
  grid: { icon: LayoutGridIcon, label: "Grid view", name: "Grid" },
  gallery: { icon: ImageIcon, label: "Gallery view", name: "Gallery" },
  list: { icon: ListIcon, label: "List view", name: "List" },
} as const;

interface ViewToggleProps<TModes extends readonly ViewMode[]> {
  readonly modes: TModes;
  readonly value: TModes[number];
  readonly onValueChange: (value: TModes[number]) => void;
}

export function ViewToggle<const TModes extends readonly ViewMode[]>({
  modes,
  value,
  onValueChange,
}: ViewToggleProps<TModes>): React.JSX.Element {
  return (
    <ToggleGroup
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
              <option.icon />
            </ToggleGroupItem>
          </ControlTooltip>
        );
      })}
    </ToggleGroup>
  );
}
