import { Slider } from "@/components/ui/slider";
import { LayoutGridIcon } from "@/components/icons/layout-grid-icon";

interface GridSizeSliderProps {
  readonly value: number;
  readonly onValueChange: (value: number) => void;
}

export function GridSizeSlider({ value, onValueChange }: GridSizeSliderProps): React.JSX.Element {
  return (
    <div className="flex w-full max-w-48 items-center justify-center gap-1.5">
      <LayoutGridIcon className="size-3 shrink-0 text-muted-foreground" />
      <Slider
        aria-label="Grid size"
        value={[value]}
        onValueChange={(val) => {
          onValueChange(Array.isArray(val) ? val[0] : val);
        }}
        min={120}
        max={300}
        step={10}
      />
      <LayoutGridIcon className="size-4 shrink-0 text-muted-foreground" />
    </div>
  );
}
