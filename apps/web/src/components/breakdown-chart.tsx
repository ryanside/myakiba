import { Fragment, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const MIN_VISIBLE_SEGMENT_PERCENTAGE = 3;

export interface BreakdownChartData {
  readonly id: string;
  readonly label: string;
  readonly color: string;
  readonly percentage: number;
  /** With it, the item's segment gets a tooltip of its label, this text and its percentage. */
  readonly detail?: string;
}

interface BreakdownChartRenderState<TData extends BreakdownChartData> {
  readonly item: TData;
  readonly rowProps: {
    readonly className: string;
    readonly style: CSSProperties;
    readonly onMouseEnter: () => void;
    readonly onMouseLeave: () => void;
  };
  readonly markerProps: {
    readonly className: string;
    readonly style: CSSProperties;
  };
}

interface BreakdownChartProps<TData extends BreakdownChartData> {
  readonly data: readonly TData[] | undefined;
  readonly isLoading: boolean;
  readonly children: (state: BreakdownChartRenderState<TData>) => ReactNode;
  readonly emptyMessage: ReactNode;
  readonly variant?: "default" | "scrollable";
}

const STACKED_LEGEND_CLASS_NAME = "flex flex-col gap-0.5";

const CHART_VARIANTS = {
  default: {
    legendClassName: STACKED_LEGEND_CLASS_NAME,
    rowClassName: "flex cursor-default items-center gap-2.5 py-1 transition-opacity duration-200",
    skeletonLegendClassName: STACKED_LEGEND_CLASS_NAME,
  },
  scrollable: {
    legendClassName:
      "-mx-(--frame-panel-p) flex max-h-50 flex-col gap-0 overflow-y-auto pb-4 scroll-fade-b",
    rowClassName:
      "flex items-center gap-2.5 px-(--frame-panel-p) py-1 transition-opacity duration-200",
    skeletonLegendClassName: "flex flex-col",
  },
} as const;

const SKELETON_ROWS = [
  { label: "w-24", detail: "w-9", value: "w-16" },
  { label: "w-32", detail: "w-11", value: "w-20" },
  { label: "w-20", detail: "w-8", value: "w-14" },
] as const;

function BreakdownChartSkeleton({ variant }: { readonly variant: keyof typeof CHART_VARIANTS }) {
  return (
    <>
      <Skeleton className="h-2.5 w-full rounded-sm" />
      <div className={CHART_VARIANTS[variant].skeletonLegendClassName}>
        {SKELETON_ROWS.map((row) => (
          <div key={row.label} className="flex h-7 items-center gap-2.5 py-1">
            <Skeleton className="h-4 w-1.5 shrink-0 rounded-full" />
            <Skeleton className={`h-3.5 ${row.label}`} />
            <Skeleton className={`h-3 ${row.detail}`} />
            <Skeleton className={`ml-auto h-3.5 ${row.value}`} />
          </div>
        ))}
      </div>
    </>
  );
}

export function BreakdownChart<TData extends BreakdownChartData>({
  data,
  isLoading,
  children,
  emptyMessage,
  variant = "default",
}: BreakdownChartProps<TData>): ReactNode {
  const [hoveredItemId, setHoveredItemId] = useState<string | null>(null);
  const items = data ?? [];
  const variantStyles = CHART_VARIANTS[variant];

  if (isLoading) {
    return (
      <div className="flex flex-col gap-3" aria-busy aria-hidden>
        <BreakdownChartSkeleton variant={variant} />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <p className="animate-data-in py-4 text-center text-sm text-muted-foreground">
        {emptyMessage}
      </p>
    );
  }

  const legend = (
    <div className={variantStyles.legendClassName}>
      {items.map((item) => {
        const isHovered = hoveredItemId === item.id;
        const isOtherHovered = hoveredItemId !== null && hoveredItemId !== item.id;
        const state: BreakdownChartRenderState<TData> = {
          item,
          rowProps: {
            className: variantStyles.rowClassName,
            style: { opacity: isOtherHovered ? 0.4 : 1 },
            onMouseEnter: () => setHoveredItemId(item.id),
            onMouseLeave: () => setHoveredItemId(null),
          },
          markerProps: {
            className: "h-4 shrink-0 rounded-full transition-[width] duration-200",
            style: {
              backgroundColor: item.color,
              width: isHovered ? "0.5rem" : "0.375rem",
            },
          },
        };

        return <Fragment key={item.id}>{children(state)}</Fragment>;
      })}
    </div>
  );

  return (
    <div className="flex flex-1 flex-col gap-3">
      <TooltipProvider delay={0}>
        <div className="animate-data-in flex h-2.5 w-full gap-px overflow-hidden rounded-sm">
          {items.map((item) => {
            const isOtherHovered = hoveredItemId !== null && hoveredItemId !== item.id;
            const segment = (
              <div
                className="cursor-default transition-opacity duration-200 first:rounded-l-sm last:rounded-r-sm"
                style={{
                  width: `${item.percentage > 0 && item.percentage < MIN_VISIBLE_SEGMENT_PERCENTAGE ? MIN_VISIBLE_SEGMENT_PERCENTAGE : item.percentage}%`,
                  backgroundColor: item.color,
                  opacity: isOtherHovered ? 0.3 : 1,
                }}
                onMouseEnter={() => setHoveredItemId(item.id)}
                onMouseLeave={() => setHoveredItemId(null)}
              />
            );
            if (item.detail === undefined) return <Fragment key={item.id}>{segment}</Fragment>;
            return (
              <Tooltip key={item.id} open={hoveredItemId === item.id}>
                <TooltipTrigger render={segment} />
                <TooltipContent side="top">
                  <div className="flex flex-col gap-0.5">
                    <p className="text-xs font-medium">{item.label}</p>
                    <p className="flex items-baseline gap-3 text-xs">
                      <span className="tabular-nums">{item.detail}</span>
                      <span className="text-background/70 tabular-nums">
                        {item.percentage.toFixed(1)}%
                      </span>
                    </p>
                  </div>
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      </TooltipProvider>

      <div className="animate-data-in">{legend}</div>
    </div>
  );
}
