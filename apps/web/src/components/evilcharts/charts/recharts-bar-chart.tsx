"use client";

import {
  Bar as RechartsBar,
  BarChart as RechartsBarChart,
  CartesianGrid,
  Rectangle,
  XAxis as RechartsXAxis,
  YAxis as RechartsYAxis,
} from "recharts";
import {
  createContext,
  use,
  useCallback,
  useLayoutEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ComponentProps, ReactNode } from "react";
import {
  ChartContainer,
  getColorsCount,
  getLoadingData,
  LoadingIndicator,
} from "@/components/evilcharts/ui/recharts-chart";
import type { ChartConfig, ChartDataRow } from "@/components/evilcharts/ui/recharts-chart";
import { motion } from "motion/react";
import { useMotionPreference } from "@/hooks/use-appearance";
import * as z from "zod";

const DEFAULT_BAR_RADIUS = 2;
const LOADING_BAR_DATA_KEY = "loading";
const LOADING_ANIMATION_DURATION = 2000; // in milliseconds
const BAR_GROW_DURATION = 0.5; // per-bar grow-in length, in seconds
const BAR_STAGGER = 0.05; // delay between consecutive bars, in seconds
const REVEAL_EASE: [number, number, number, number] = [0, 0.7, 0.5, 1];

type BarChartContextValue = {
  config: ChartConfig;
  isLoading: boolean;
  introStartedAt: number;
  dataLength: number;
};

const BarChartContext = createContext<BarChartContextValue | null>(null);

function useBarChart() {
  const context = use(BarChartContext);

  if (!context) {
    throw new Error("Bar chart parts (<Bar />, <XAxis />, …) must be used within <EvilBarChart />");
  }

  return context;
}

type ValidateConfigKeys<TData, TConfig> = {
  [K in keyof TConfig]: K extends keyof TData ? ChartConfig[string] : never;
};

type EvilBarChartProps<
  TData extends ChartDataRow,
  TConfig extends Record<string, ChartConfig[string]>,
> = {
  config: TConfig & ValidateConfigKeys<TData, TConfig>;
  data: readonly TData[];
  children: ReactNode;
  className?: string;
  chartProps?: ComponentProps<typeof RechartsBarChart>;
  isLoading?: boolean;
};

export function EvilBarChart<
  TData extends ChartDataRow,
  TConfig extends Record<string, ChartConfig[string]>,
>({
  config,
  data,
  children,
  className,
  chartProps,
  isLoading = false,
}: EvilBarChartProps<TData, TConfig>) {
  const chartId = useId();
  const [introStartedAt, setIntroStartedAt] = useState(() => Date.now());
  const previousIsLoading = useRef(isLoading);
  const { loadingData, onShimmerExit } = useLoadingData(isLoading);

  useLayoutEffect(() => {
    if (previousIsLoading.current && !isLoading) {
      setIntroStartedAt(Date.now());
    }
    previousIsLoading.current = isLoading;
  }, [isLoading]);

  const contextValue = useMemo<BarChartContextValue>(
    () => ({ config, isLoading, introStartedAt, dataLength: data.length }),
    [config, isLoading, introStartedAt, data.length],
  );

  return (
    <BarChartContext value={contextValue}>
      <ChartContainer className={className} config={config}>
        <LoadingIndicator isLoading={isLoading} />
        <RechartsBarChart
          id={chartId}
          accessibilityLayer
          data={isLoading ? loadingData : data}
          {...chartProps}
        >
          {children}
          {isLoading && <LoadingBar chartId={chartId} onShimmerExit={onShimmerExit} />}
        </RechartsBarChart>
      </ChartContainer>
    </BarChartContext>
  );
}

type BarProps = {
  dataKey: string; // series key — must exist on the data and config
  barProps?: ComponentProps<typeof RechartsBar>;
};

function Bar({ dataKey, barProps }: BarProps) {
  const { config, isLoading, introStartedAt, dataLength } = useBarChart();
  const id = useId();
  const shouldReduceMotion = useMotionPreference().reduce;

  if (isLoading) return null;

  const customBarProps = { id, dataKey, introStartedAt, dataLength };

  const renderBar: BarRenderer = (renderProps) => (
    <CustomBar {...renderProps} {...customBarProps} grows={!shouldReduceMotion} />
  );
  const renderActiveBar: BarRenderer = (renderProps) => (
    <CustomBar {...renderProps} {...customBarProps} grows={false} />
  );
  const barRenderers = Object.fromEntries([
    ["shape", renderBar],
    ["activeBar", renderActiveBar],
  ]) as Pick<ComponentProps<typeof RechartsBar>, "shape" | "activeBar">;

  return (
    <>
      <RechartsBar
        dataKey={dataKey}
        fill={`url(#${id}-colors-${dataKey})`}
        radius={DEFAULT_BAR_RADIUS}
        isAnimationActive={false}
        {...barRenderers}
        {...barProps}
      />
      <defs>
        <ColorGradient id={id} dataKey={dataKey} config={config} />
        <GradientPattern id={id} dataKey={dataKey} />
      </defs>
    </>
  );
}

type XAxisProps = ComponentProps<typeof RechartsXAxis>;

function XAxis({
  tickLine = false,
  axisLine = false,
  tickMargin = 8,
  minTickGap = 8,
  ...props
}: XAxisProps) {
  const { isLoading } = useBarChart();

  if (isLoading) return null;

  return (
    <RechartsXAxis
      tickLine={tickLine}
      axisLine={axisLine}
      tickMargin={tickMargin}
      minTickGap={minTickGap}
      {...props}
    />
  );
}

type YAxisProps = ComponentProps<typeof RechartsYAxis>;

function YAxis({
  tickLine = false,
  axisLine = false,
  tickMargin = 8,
  minTickGap = 8,
  width = "auto",
  ...props
}: YAxisProps) {
  const { isLoading } = useBarChart();

  if (isLoading) return null;

  return (
    <RechartsYAxis
      tickLine={tickLine}
      axisLine={axisLine}
      tickMargin={tickMargin}
      minTickGap={minTickGap}
      width={width}
      {...props}
    />
  );
}

type GridProps = ComponentProps<typeof CartesianGrid>;

function Grid({ strokeDasharray = "3 3", vertical = false, ...props }: GridProps) {
  return <CartesianGrid strokeDasharray={strokeDasharray} vertical={vertical} {...props} />;
}

type BarRenderer = Extract<
  NonNullable<ComponentProps<typeof RechartsBar>["activeBar"]>,
  (props: never) => ReactNode
>;
type BarGeometryProps = Parameters<BarRenderer>[0];

type CustomBarProps = {
  id: string;
  dataKey: string;
  grows: boolean;
  introStartedAt: number;
  dataLength: number;
} & BarGeometryProps;

/**
 * Custom bar shape. Renders the visible bar with an invisible full-height
 * rectangle behind it to keep the whole column hoverable and clickable.
 */
const CustomBar = (props: CustomBarProps) => {
  const {
    x = 0,
    y = 0,
    width = 0,
    height = 0,
    id,
    dataKey,
    grows,
    introStartedAt,
    dataLength,
  } = props;

  const index = props.index ?? -1;
  const grow = grows ? getBarGrowAnimation(index, dataLength, introStartedAt) : null;

  const visibleBar = (
    <Rectangle
      x={x}
      y={y}
      width={Math.max(0, width)}
      height={Math.max(0, height - 3)}
      radius={DEFAULT_BAR_RADIUS}
      fill={`url(#${id}-gradient-${dataKey})`}
    />
  );

  return (
    <g>
      {/* Transparent bar geometry keeps the painted area interactive during animation */}
      <Rectangle {...props} fill="transparent" />
      {/* The painted bar grows in from its baseline; the hit rect above stays put */}
      {grow ? (
        <motion.g
          initial={grow.initial}
          animate={grow.animate}
          transition={grow.transition}
          style={grow.style}
        >
          {visibleBar}
        </motion.g>
      ) : (
        visibleBar
      )}
    </g>
  );
};

/**
 * The intro is anchored to `introStartedAt` (stamped once when the chart
 * mounts) rather than to component mount. Recharts remounts every bar whenever
 * the chart re-renders — e.g. on hover-highlight — so a mount-based animation
 * would replay endlessly. Reading elapsed time instead makes it a true
 * one-shot: a bar past its window renders static, and a bar caught mid-grow
 * resumes from the progress it should already be at.
 */
const getBarGrowAnimation = (index: number, dataLength: number, introStartedAt: number) => {
  if (index < 0 || dataLength <= 0) return null;

  const startMs = index * BAR_STAGGER * 1000;
  const durationMs = BAR_GROW_DURATION * 1000;
  const endMs = startMs + durationMs;
  const elapsed = Date.now() - introStartedAt;

  if (elapsed >= endMs) return null;

  const from = elapsed <= startMs ? 0 : (elapsed - startMs) / durationMs;
  const transition = {
    duration: (endMs - Math.max(elapsed, startMs)) / 1000,
    ease: REVEAL_EASE,
    delay: Math.max(0, startMs - elapsed) / 1000,
  };

  return { initial: { scaleY: from }, animate: { scaleY: 1 }, transition, style: { originY: 1 } };
};

type StyleProps = {
  id: string;
  dataKey: string;
};

const ColorGradient = ({ id, dataKey, config }: StyleProps & { config: ChartConfig }) => {
  const colorsCount = getColorsCount(config[dataKey] ?? {});

  return (
    <linearGradient id={`${id}-colors-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
      {colorsCount === 1 ? (
        <>
          <stop offset="0%" stopColor={`var(--color-${dataKey}-0)`} />
          <stop offset="100%" stopColor={`var(--color-${dataKey}-0)`} />
        </>
      ) : (
        Array.from({ length: colorsCount }, (_, index) => {
          const offset = `${(index / (colorsCount - 1)) * 100}%`;
          return (
            <stop
              key={offset}
              offset={offset}
              stopColor={`var(--color-${dataKey}-${index}, var(--color-${dataKey}-0))`}
            />
          );
        })
      )}
    </linearGradient>
  );
};

const GradientPattern = ({ id, dataKey }: StyleProps) => {
  return (
    <>
      <linearGradient id={`${id}-gradient-mask-gradient`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="20%" stopColor="white" stopOpacity={1} />
        <stop offset="90%" stopColor="white" stopOpacity={0} />
      </linearGradient>
      <mask id={`${id}-gradient-mask-${dataKey}`}>
        <rect width="100%" height="100%" fill={`url(#${id}-gradient-mask-gradient)`} />
      </mask>
      <pattern
        id={`${id}-gradient-${dataKey}`}
        patternUnits="userSpaceOnUse"
        width="100%"
        height="100%"
      >
        <rect
          width="100%"
          height="100%"
          fill={`url(#${id}-colors-${dataKey})`}
          mask={`url(#${id}-gradient-mask-${dataKey})`}
        />
      </pattern>
    </>
  );
};

const generateEasedGradientStops = (steps = 17, minOpacity = 0.05, maxOpacity = 0.9) => {
  return Array.from({ length: steps }, (_, i) => {
    const t = i / (steps - 1);
    const eased = Math.sin(t * Math.PI) ** 2;
    const opacity = minOpacity + eased * (maxOpacity - minOpacity);
    return { offset: `${(t * 100).toFixed(0)}%`, opacity: Number(opacity.toFixed(3)) };
  });
};

/**
 * Hook to manage loading data with pixel-perfect shimmer synchronization.
 *
 * Uses motion.dev's onUpdate callback to ensure chart data is only regenerated
 * when the shimmer has completely exited the visible area. This eliminates
 * timing drift issues from setTimeout/setInterval.
 */
export function useLoadingData(isLoading: boolean) {
  const [loadingDataKey, setLoadingDataKey] = useState(false);

  const onShimmerExit = useCallback(() => {
    if (isLoading) {
      setLoadingDataKey((prev) => !prev);
    }
  }, [isLoading]);

  const loadingData = useMemo(
    () => getLoadingData(12, 20, 80),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loadingDataKey is unread, and its toggle recomputes the loading data when the shimmer exits (until 2027-04-16, approved by root, pending operator review)
    [loadingDataKey],
  );

  return { loadingData, onShimmerExit };
}

const LoadingBar = ({ chartId, onShimmerExit }: { chartId: string; onShimmerExit: () => void }) => {
  return (
    <>
      <RechartsBar
        dataKey={LOADING_BAR_DATA_KEY}
        fill="currentColor"
        fillOpacity={0.15}
        radius={DEFAULT_BAR_RADIUS}
        isAnimationActive={false}
        legendType="none"
        style={{ mask: `url(#${chartId}-loading-mask)` }}
      />
      <defs>
        <LoadingBarPattern chartId={chartId} onShimmerExit={onShimmerExit} />
      </defs>
    </>
  );
};

/**
 * Animated shimmer pattern for the loading skeleton.
 *
 * The visible chart area is normalized to 0-1, the shimmer gradient has width 1,
 * and the pattern is 3x wide so the shimmer has buffer on both sides. The motion
 * rect travels x from -1 to 2; onShimmerExit fires as it crosses x=1, letting the
 * data swap happen while the shimmer is off-screen for a seamless loop.
 */
const LoadingBarPattern = ({
  chartId,
  onShimmerExit,
}: {
  chartId: string;
  onShimmerExit: () => void;
}) => {
  const shouldReduceMotion = useMotionPreference().reduce;
  const gradientStops = generateEasedGradientStops();

  // 1 (left buffer) + 1 (visible) + 1 (right buffer)
  const patternWidth = 3;
  const startX = -1;
  const endX = 2;

  const lastXRef = useRef(startX);

  return (
    <>
      <linearGradient id={`${chartId}-loading-mask-gradient`} x1="0" y1="0" x2="1" y2="0">
        {gradientStops.map(({ offset, opacity }) => (
          <stop key={offset} offset={offset} stopColor="white" stopOpacity={opacity} />
        ))}
      </linearGradient>
      <pattern
        id={`${chartId}-loading-mask-pattern`}
        patternUnits="objectBoundingBox"
        patternContentUnits="objectBoundingBox"
        patternTransform="rotate(25)"
        width={patternWidth}
        height="1"
        x="0"
        y="0"
      >
        {shouldReduceMotion ? (
          <rect x={startX} width={patternWidth} height="1" fill="white" />
        ) : (
          <motion.rect
            y="0"
            width="1"
            height="1"
            fill={`url(#${chartId}-loading-mask-gradient)`}
            initial={{ x: startX }}
            animate={{ x: endX }}
            transition={{
              duration: LOADING_ANIMATION_DURATION / 1000,
              ease: "linear",
              repeat: Infinity,
              repeatType: "loop",
            }}
            onUpdate={(latest) => {
              const latestX = z.number().safeParse(latest.x);
              const xValue = latestX.success ? latestX.data : startX;
              const lastX = lastXRef.current;

              // Fire once per loop, when the shimmer fully exits the visible area
              if (xValue >= 1 && lastX < 1) {
                onShimmerExit();
              }

              lastXRef.current = xValue;
            }}
          />
        )}
      </pattern>
      <mask id={`${chartId}-loading-mask`} maskUnits="userSpaceOnUse">
        <rect width="100%" height="100%" fill={`url(#${chartId}-loading-mask-pattern)`} />
      </mask>
    </>
  );
};

EvilBarChart.Bar = Bar;
EvilBarChart.XAxis = XAxis;
EvilBarChart.YAxis = YAxis;
EvilBarChart.Grid = Grid;
