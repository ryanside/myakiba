import { useMemo } from "react";
import { Stage, Window } from "@/components/stageshow/kit";
import type { Act, Layout, Point } from "@/components/stageshow/kit";
import {
  MONTHS_IN,
  MonthlyBars,
  RangePresets,
  ScopeTabs,
  SPEND_IN,
  SpendHeadline,
} from "@/components/showcase/screens/expenses-parts";
import type { Range } from "@/components/showcase/screens/expenses-parts";
import type { DemoProps } from "../demo-props";
import "./expenses-presets.css";

type S = { readonly range: Range };

const COMPACT_MAX_LABELS = {
  "this-year": 6,
  "last-year": 6,
  "all-time": 3,
} satisfies Record<Range, number>;

const OFFSTAGE_CURSOR = {
  wide: { x: 480, y: 560 },
  compact: { x: 180, y: 500 },
} as const satisfies Record<Layout, Point>;

const CLICKS = ["last-year", "all-time", "this-year"] as const satisfies readonly Range[];

async function script(a: Act<S>): Promise<void> {
  await a.wait(1800);
  for (const range of CLICKS) {
    const at = { at: range, x: 0.5, y: 0.6 };
    await a.moveCursor(at, { duration: 700 });
    await a.wait(160);
    await a.click(at);
    await a.set({ range });
    await a.wait(range === "all-time" ? 3400 : 2600);
  }
  await a.moveCursor(OFFSTAGE_CURSOR[a.layout], { duration: 700 });
  await a.wait(600);
}

export function ExpensesPresetsDemo({ theme }: DemoProps) {
  const now = useMemo(() => new Date(), []);
  return (
    <Stage<S>
      width={960}
      height={480}
      compact={{ below: 560, width: 358, height: 420 }}
      theme={theme}
      play="loop"
      initial={{ range: "this-year" }}
      script={script}
      cursor={{ at: { wide: OFFSTAGE_CURSOR.wide, compact: OFFSTAGE_CURSOR.compact } }}
      className="look-myakiba mk-expenses-presets"
    >
      {(s, _rect, layout) => (
        <Window className="mk-expenses-presets-win">
          <div className="mk-expenses-presets-body flex flex-col gap-4 bg-background text-foreground">
            <RangePresets active={s.range} />
            <SpendHeadline key={s.range} spend={SPEND_IN[s.range]} className="animate-data-in" />
            {layout === "wide" ? <ScopeTabs /> : null}
            <div className="mk-expenses-presets-chart">
              <MonthlyBars
                key={s.range}
                months={MONTHS_IN[s.range]}
                maxLabels={layout === "wide" ? 12 : COMPACT_MAX_LABELS[s.range]}
                now={now}
              />
            </div>
          </div>
        </Window>
      )}
    </Stage>
  );
}
