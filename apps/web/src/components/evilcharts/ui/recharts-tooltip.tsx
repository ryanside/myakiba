import { getPayloadConfigFromPayload, useChart } from "@/components/evilcharts/ui/recharts-chart";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import * as RechartsPrimitive from "recharts";
import * as z from "zod";
import * as React from "react";

type ContentProps = RechartsPrimitive.DefaultTooltipContentProps<ValueType, NameType>;

function ChartTooltipContent({
  active,
  payload,
  label,
  labelFormatter,
  formatter,
}: Partial<ContentProps> &
  Required<Pick<ContentProps, "labelFormatter" | "formatter">> & { active?: boolean }) {
  const { config } = useChart();

  const tooltipLabel = React.useMemo(() => {
    if (!payload?.[0]) {
      return null;
    }

    const item = payload[0];
    const key = `${item?.dataKey ?? item?.name ?? "value"}`;
    const itemConfig = getPayloadConfigFromPayload(config, item, key);
    const stringLabel = z.string().safeParse(label);
    const value = stringLabel.success
      ? (config[stringLabel.data]?.label ?? stringLabel.data)
      : itemConfig?.label;

    return <div className="font-medium">{labelFormatter(value, payload)}</div>;
  }, [label, labelFormatter, payload, config]);

  if (!active || !payload?.length) {
    // Empty tooltip - to prevent position getting 0.0 so it doesnt animate tooltip every time from 0.0 origin
    return <span className="p-4" />;
  }

  return (
    <div className="border-border/50 grid min-w-32 items-start gap-1.5 border px-2.5 py-1.5 text-xs shadow-xl rounded-lg bg-background">
      {tooltipLabel}
      <div className="grid gap-1.5">
        {payload
          .filter((item) => item.type !== "none")
          .map((item, index) => (
            <div key={index} className="flex w-full flex-wrap gap-2 items-center">
              {item.value !== undefined && item.name
                ? formatter(item.value, item.name, item, index, item.payload)
                : null}
            </div>
          ))}
      </div>
    </div>
  );
}

const ChartTooltip = ({
  animationDuration = 200,
  ...props
}: React.ComponentProps<typeof RechartsPrimitive.Tooltip>) => (
  <RechartsPrimitive.Tooltip animationDuration={animationDuration} {...props} />
);

export { ChartTooltip, ChartTooltipContent };
