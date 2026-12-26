import { Slider } from "@/components/ui/slider";
import { HugeiconsIcon } from "@hugeicons/react";
import GridViewIcon from "@hugeicons/core-free-icons/GridViewIcon";

interface GridSizeSliderProps {
  readonly value: number;
  readonly onValueChange: (value: number) => void;
}

export function GridSizeSlider({ value, onValueChange }: GridSizeSliderProps): React.JSX.Element {
  return (
    <div className="flex w-full max-w-48 items-center justify-center gap-1.5">
      <HugeiconsIcon icon={GridViewIcon} className="size-3 shrink-0 text-muted-foreground" />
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
      <HugeiconsIcon icon={GridViewIcon} className="size-4 shrink-0 text-muted-foreground" />
    </div>
  );
}
