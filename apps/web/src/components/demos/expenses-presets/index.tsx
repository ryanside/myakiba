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

// The Expenses page's date range presets. Beats: the page at rest on This
// year; the pointer clicks Last year, and the headline and the monthly bars
// change to that year's; then All time, three years of bars; then back to
// This year, and the pointer leaves. Loops. The presets, the headline and the
// bars are the homepage Expenses screen's own parts, so the two agree.

type S = { readonly range: Range };

// Where the cursor waits between loops: below the stage, out of sight
const REST = {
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
  await a.moveCursor(REST[a.layout], { duration: 700 });
  await a.wait(600);
}

export function ExpensesPresetsDemo({ theme }: DemoProps) {
  return (
    <Stage<S>
      width={960}
      height={480}
      compact={{ below: 560, width: 358, height: 420 }}
      theme={theme}
      play="loop"
      initial={{ range: "this-year" }}
      script={script}
      cursor={{ at: { wide: REST.wide, compact: REST.compact } }}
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
                labels={layout === "wide" ? 12 : 6}
              />
            </div>
          </div>
        </Window>
      )}
    </Stage>
  );
}
