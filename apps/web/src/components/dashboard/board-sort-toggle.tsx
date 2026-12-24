import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useBoardSort } from "@/hooks/use-board-sort";

export function BoardSortToggle() {
  const [sort, setSort] = useBoardSort();
  return (
    <ToggleGroup
      aria-label="Card order"
      value={[sort]}
      onValueChange={([picked]) => {
        if (picked === "date" || picked === "manual") setSort(picked);
      }}
      variant="segmented"
      size="sm"
      spacing={0.5}
    >
      <ToggleGroupItem value="date">By date</ToggleGroupItem>
      <ToggleGroupItem value="manual">Manual</ToggleGroupItem>
    </ToggleGroup>
  );
}
