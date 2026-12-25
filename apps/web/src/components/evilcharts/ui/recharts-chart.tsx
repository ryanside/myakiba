"use client";

import * as RechartsPrimitive from "recharts";
import * as z from "zod";
import { cn } from "@/lib/utils";
import * as React from "react";
import type { Payload as RechartsPayload } from "recharts/types/component/DefaultTooltipContent";

// Format: { THEME_NAME: CSS_SELECTOR }
const THEMES = { light: "", dark: ".dark" } as const;
const DEFAULT_INITIAL_DIMENSION = { width: 320, height: 200 } as const;

type ThemeKey = keyof typeof THEMES;

type ThemeColorsBase = Partial<Record<ThemeKey, string[]>>;

type AtLeastOneThemeColor = {
  [K in ThemeKey]: Required<Pick<ThemeColorsBase, K>> & Partial<Omit<ThemeColorsBase, K>>;
}[ThemeKey];

const VALID_THEME_KEYS = Object.keys(THEMES) as ThemeKey[];

export type ChartConfig = Record<
  string,
  {
    label?: React.ReactNode;
    colors?: AtLeastOneThemeColor;
  }
>;

type ChartDataValue = string | number | null | undefined;

export type ChartDataRow = Record<string, ChartDataValue>;

const payloadKeySchema = z.union([z.string(), z.number()]);
const payloadRecordSchema = z.looseObject({});

function readPayloadKey(payload: RechartsPayload, key: string) {
  const directRecord = payloadRecordSchema.safeParse(payload);
  if (directRecord.success) {
    const directValue = payloadKeySchema.safeParse(directRecord.data[key]);
    if (directValue.success) return directValue.data;
  }

  const nestedRecord = payloadRecordSchema.safeParse(payload.payload);
  if (!nestedRecord.success) return;
  const nestedValue = payloadKeySchema.safeParse(nestedRecord.data[key]);
  return nestedValue.success ? nestedValue.data : undefined;
}

interface ChartContextProps {
  config: ChartConfig;
}

const ChartContext = React.createContext<ChartContextProps | null>(null);

export function useChart() {
  const context = React.useContext(ChartContext);

  if (!context) {
    throw new Error("useChart must be used within a <ChartContainer />");
  }

  return context;
}

interface ChartContainerProps {
  config: ChartConfig;
  className?: string;
  children: React.ReactNode;
}

function ChartContainer({ config, className, children }: Readonly<ChartContainerProps>) {
  const chartId = `chart-${React.useId()}`;
  const contextValue = React.useMemo(() => ({ config }), [config]);

  return (
    <ChartContext.Provider value={contextValue}>
      <div
        data-slot="chart"
        data-chart={chartId}
        className={cn(
          "min-h-0 w-full flex-1",
          "[&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground [&_.recharts-cartesian-grid_line[stroke='#ccc']]:stroke-border/50 [&_.recharts-curve.recharts-tooltip-cursor]:stroke-border [&_.recharts-polar-grid_[stroke='#ccc']]:stroke-border [&_.recharts-radial-bar-background-sector]:fill-muted [&_.recharts-rectangle.recharts-tooltip-cursor]:fill-muted [&_.recharts-reference-line_[stroke='#ccc']]:stroke-border relative flex flex-col justify-center text-xs [&_.recharts-dot[stroke='#fff']]:stroke-transparent [&_.recharts-layer]:outline-hidden [&_.recharts-sector]:outline-hidden [&_.recharts-sector[stroke='#fff']]:stroke-transparent [&_.recharts-surface]:outline-hidden [&_[class*=recharts-zIndex-layer]]:outline-hidden",
          "aspect-video",
          className,
        )}
      >
        <ChartStyle id={chartId} config={config} />
        <RechartsPrimitive.ResponsiveContainer
          className="min-h-0 w-full flex-1"
          initialDimension={DEFAULT_INITIAL_DIMENSION}
        >
          {children}
        </RechartsPrimitive.ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  );
}

function LoadingIndicator({ isLoading }: { isLoading: boolean }) {
  if (!isLoading) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
      <div className="text-primary bg-background flex items-center justify-center gap-2 rounded-md border px-2 py-0.5 text-sm">
        <div className="border-border border-t-primary h-3 w-3 animate-spin rounded-full border" />
        <span>Loading</span>
      </div>
    </div>
  );
}

const ChartStyle = ({ id, config }: { id: string; config: ChartConfig }) => {
  const colorConfig = Object.entries(config).filter(([, itemConfig]) => itemConfig.colors);

  if (!colorConfig.length) {
    return null;
  }

  const generateCssVars = (theme: keyof typeof THEMES) =>
    colorConfig
      .flatMap(([key, itemConfig]) => {
        const colorsArray = itemConfig.colors?.[theme];
        if (!colorsArray || !Array.isArray(colorsArray) || colorsArray.length === 0) {
          return [];
        }

        return colorsArray.map((color, index) => `  --color-${key}-${index}: ${color};`);
      })
      .filter(Boolean)
      .join("\n");

  const css = Object.entries(THEMES)
    .map(
      ([theme, prefix]) =>
        `${prefix} [data-chart=${id}] {\n${generateCssVars(theme as keyof typeof THEMES)}\n}`,
    )
    .join("\n");

  return <style>{css}</style>;
};

export function getPayloadConfigFromPayload(
  config: ChartConfig,
  payload: RechartsPayload,
  key: string,
) {
  const payloadKey = readPayloadKey(payload, key);
  const configLabelKey = z.string().safeParse(payloadKey);
  const resolvedKey = configLabelKey.success ? configLabelKey.data : key;
  return resolvedKey in config ? config[resolvedKey] : config[key];
}

function getColorsCount(config: ChartConfig[string]): number {
  if (!config.colors) return 1;
  const counts = VALID_THEME_KEYS.map((theme) => config.colors?.[theme]?.length ?? 0);
  return Math.max(...counts, 1);
}

export const getLoadingData = (points = 10, min = 0, max = 70) => {
  const range = max - min;
  return Array.from({ length: points }, () => ({
    loading: Math.floor(Math.random() * range) + min,
  }));
};

export { ChartContainer, LoadingIndicator, getColorsCount };
