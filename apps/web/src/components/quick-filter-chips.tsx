import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Change, QuickOption } from "@/lib/filter-fields";

const ALL = "All";

export function QuickFilterChips<Search>({
  options,
  filters,
  isAll,
  toAll,
  setFilters,
}: {
  readonly options: readonly QuickOption<Search>[];
  readonly filters: Search;
  readonly isAll?: boolean;
  readonly toAll: Change<Search>;
  readonly setFilters: (change: Change<Search>) => void;
}): React.ReactElement {
  const pressed = options.filter(({ isOn }) => isOn(filters)).map(({ label }) => label);
  const showsAll = isAll ?? pressed.length === 0;
  const handleValueChange = (values: readonly string[]): void => {
    const option = options.find(({ label }) => values.includes(label) !== pressed.includes(label));
    if (option) setFilters(option.toggle);
    else if (values.includes(ALL) && !showsAll) setFilters(toAll);
  };

  return (
    <ToggleGroup
      value={showsAll ? [ALL] : pressed}
      onValueChange={handleValueChange}
      multiple
      variant="pill"
      size="sm"
      spacing={1.5}
      className="flex-wrap"
      aria-label="Quick filters"
    >
      <ToggleGroupItem value={ALL}>{ALL}</ToggleGroupItem>
      {options.map(({ label }) => (
        <ToggleGroupItem key={label} value={label}>
          {label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
