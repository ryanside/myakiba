import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const ALL = "All";

export function QuickFilterChips<T extends string>({
  options,
  selected,
  isAll = selected.length === 0,
  onChange,
}: {
  readonly options: readonly T[];
  readonly selected: readonly T[];
  /** Whether no filter is on. Pass it when a filter can be on without any chip selected. */
  readonly isAll?: boolean;
  readonly onChange: (selected: T[], isAll: boolean) => void;
}): React.ReactElement {
  const isOption = (value: string): value is T => options.some((option) => option === value);
  const handleValueChange = (values: string[]): void => {
    const pressedAll = values.includes(ALL) && !isAll;
    onChange(pressedAll ? [] : values.filter(isOption), pressedAll);
  };

  return (
    <ToggleGroup
      value={isAll ? [ALL] : [...selected]}
      onValueChange={handleValueChange}
      multiple
      variant="pill"
      size="sm"
      spacing={1.5}
      className="flex-wrap"
      aria-label="Quick filters"
    >
      <ToggleGroupItem value={ALL}>{ALL}</ToggleGroupItem>
      {options.map((option) => (
        <ToggleGroupItem key={option} value={option}>
          {option}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
