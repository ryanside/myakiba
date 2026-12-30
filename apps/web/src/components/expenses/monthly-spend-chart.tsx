import type { ComponentProps, ReactNode } from "react";
import { differenceInCalendarMonths, format, parseISO } from "date-fns";
import { Text } from "recharts";
import * as z from "zod";
import type { Currency } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { EvilBarChart } from "@/components/evilcharts/charts/recharts-bar-chart";
import type { ChartConfig } from "@/components/evilcharts/ui/recharts-chart";
import { ChartTooltip, ChartTooltipContent } from "@/components/evilcharts/ui/recharts-tooltip";
import { Frame, FramePanel } from "@/components/reui/frame";
import { cn } from "@/lib/utils";

const config = {
  spend: { label: "Spend", colors: { light: ["var(--chart-1)"] } },
} satisfies ChartConfig;

type MonthSpend = { readonly month: string; readonly spend: number };
type PeriodSpend = { readonly period: string; readonly spend: number };

const monthDate = (month: string) => parseISO(`${month}-01`);
const YearPeriod = z.string().regex(/^\d{4}$/);
const MonthPeriod = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export function spendByYear(months: readonly MonthSpend[]): PeriodSpend[] {
  const years = new Map<string, number>();
  for (const { month, spend } of months) {
    const year = month.slice(0, 4);
    years.set(year, (years.get(year) ?? 0) + spend);
  }
  return [...years].map(([period, spend]) => ({ period, spend }));
}

export function spendChart(months: readonly MonthSpend[]) {
  const first = months.at(0);
  const last = months.at(-1);
  const byYear =
    first !== undefined &&
    last !== undefined &&
    differenceInCalendarMonths(monthDate(last.month), monthDate(first.month)) >= 12;
  const oneYear = new Set(months.map(({ month }) => month.slice(0, 4))).size <= 1;
  const periodLabel = (period: string, pattern: string) =>
    byYear ? period : format(monthDate(period), pattern);
  return {
    byYear,
    bars: byYear
      ? spendByYear(months)
      : months.map(({ month, spend }) => ({ period: month, spend })),
    tick: (period: string) => periodLabel(period, oneYear ? "MMM" : "MMM yy"),
    tooltipLabel: (label: ReactNode) => {
      const period = (byYear ? YearPeriod : MonthPeriod).safeParse(label);
      return period.success ? periodLabel(period.data, "MMM yyyy") : "";
    },
  };
}

export type OpenYear = (year: number, how: { readonly keyboard: boolean }) => void;

const DOOR_WIDTH = 44;
const CHART_MARGIN = 5;

function YearDoor({
  payload,
  index = 0,
  visibleTicksCount = 1,
  onOpen,
  ...label
}: ComponentProps<typeof Text> & {
  readonly payload?: { readonly value: string };
  readonly index?: number;
  readonly visibleTicksCount?: number;
  readonly onOpen: OpenYear;
}): ReactNode {
  const year = payload?.value ?? "";
  const x = Number(label.x);
  const y = Number(label.y);
  const pitch = Number(label.width) / visibleTicksCount;
  const step = Math.ceil(DOOR_WIDTH / pitch) || 1;
  const yearsAfter = visibleTicksCount - 1 - index;
  const undrawn = yearsAfter % step !== 0;
  const roomRight = pitch * (yearsAfter + 0.5) + CHART_MARGIN - 1;
  const centreInsideChart = Math.max(
    DOOR_WIDTH / 2 + 1,
    Math.min(x, x + roomRight - DOOR_WIDTH / 2),
  );
  return (
    <g
      role="button"
      tabIndex={0}
      data-undrawn={undrawn || undefined}
      className="group/year cursor-pointer outline-none"
      onClick={(event) => {
        event.stopPropagation();
        onOpen(Number(year), { keyboard: false });
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onOpen(Number(year), { keyboard: true });
      }}
    >
      <rect
        x={centreInsideChart - DOOR_WIDTH / 2}
        y={y - 7}
        width={DOOR_WIDTH}
        height={22}
        rx={6}
        strokeWidth={2}
        className="fill-none stroke-none group-focus-visible/year:stroke-foreground"
      />
      <Text
        {...label}
        x={centreInsideChart}
        className={cn(
          label.className,
          undrawn && "opacity-0",
          "group-focus-visible/year:opacity-100!",
        )}
      >
        {year}
      </Text>
    </g>
  );
}

export function MonthlySpendChart({
  subject,
  months,
  isLoading,
  currency,
  locale,
  onOpenYear,
}: {
  readonly subject: string;
  readonly months: readonly MonthSpend[];
  readonly isLoading: boolean;
  readonly currency: Currency;
  readonly locale: string;
  readonly onOpenYear?: OpenYear;
}): ReactNode {
  const isEmpty = !isLoading && months.every((month) => month.spend === 0);
  const { byYear, bars, tick, tooltipLabel } = spendChart(months);
  const money = (value: number, compact = false) =>
    formatCurrencyFromMinorUnits(value, currency, locale, { compact });
  const openYear = byYear ? onOpenYear : undefined;

  return (
    <Frame
      className="h-[280px] [&:has([data-undrawn]:focus-visible)_[role=button]_text]:opacity-0"
      aria-label={`${subject} by ${byYear ? "year" : "month"}`}
      role="figure"
    >
      <FramePanel className="flex min-h-0 flex-1 flex-col">
        {isEmpty ? (
          <p className="animate-data-in m-auto text-sm text-muted-foreground">
            No dated {subject}.
          </p>
        ) : (
          <EvilBarChart
            data={bars}
            config={config}
            isLoading={isLoading}
            className="h-full"
            chartProps={
              openYear && {
                margin: {
                  top: CHART_MARGIN,
                  right: CHART_MARGIN,
                  bottom: CHART_MARGIN,
                  left: CHART_MARGIN,
                },
                style: { cursor: "pointer" },
                // A tap sends its mousemove and click together, so the click must not wait a frame for the column.
                throttledEvents: ["touchmove", "pointermove", "scroll", "wheel"],
                onClick: ({ activeLabel }) => {
                  if (activeLabel != null) openYear(Number(activeLabel), { keyboard: false });
                },
              }
            }
          >
            <EvilBarChart.Grid />
            <EvilBarChart.XAxis
              dataKey="period"
              tickFormatter={tick}
              tick={openYear && <YearDoor onOpen={openYear} />}
              interval={openYear ? 0 : undefined}
            />
            <EvilBarChart.YAxis tickFormatter={(value) => money(Number(value), true)} />
            {isLoading ? null : (
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    labelFormatter={tooltipLabel}
                    formatter={(value) => money(Number(value))}
                  />
                }
              />
            )}
            <EvilBarChart.Bar dataKey="spend" barProps={byYear ? { maxBarSize: 96 } : undefined} />
          </EvilBarChart>
        )}
      </FramePanel>
    </Frame>
  );
}
