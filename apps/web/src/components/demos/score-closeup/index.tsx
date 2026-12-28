import type { ReactNode } from "react";
import StarIcon from "@hugeicons/core-free-icons/StarIcon";
import { HugeiconsIcon } from "@hugeicons/react";
import { Popover, Roll, Stage, Window } from "@/components/stageshow/kit";
import type { Act, Point } from "@/components/stageshow/kit";
import { getCategoryColor } from "@/lib/category-colors";
import type { DemoProps } from "../demo-props";
import { KURISU, MADOKA, MIKU_SHAOHUA, MIKU_V3, TETO } from "../items";
import type { DemoItem } from "../items";
import "../thumb.css";
import "./score-closeup.css";

type S = {
  readonly open: boolean;
  readonly preview: number | null;
  readonly score: number;
};

const initial: S = { open: false, preview: null, score: 0 };
const poster: S = { open: true, preview: null, score: 9 };

const STARS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const PICK = 9;

const cls = (name: string) => `mk-score-closeup-${name}`;

interface Row extends DemoItem {
  readonly scale: string;
  readonly count: number;
  readonly score: string;
  readonly shop: string;
}

const ABOVE: Row = {
  ...KURISU,
  scale: "1/7",
  count: 1,
  score: "8.0",
  shop: "Solaris Japan",
};
const BELOW: readonly Row[] = [
  {
    ...MADOKA,
    scale: "1/8",
    count: 1,
    score: "10.0",
    shop: "Solaris Japan",
  },
  {
    ...TETO,
    scale: "",
    count: 2,
    score: "",
    shop: "AmiAmi",
  },
  {
    ...MIKU_SHAOHUA,
    scale: "1/7",
    count: 1,
    score: "9.0",
    shop: "AmiAmi",
  },
];

const HIT = 2;

function starAt(p: Point, a: Act<S>): number | null {
  const scale = a.rect("star-1").width / 20;
  const reach = HIT * scale;
  for (const n of STARS) {
    const r = a.rect(`star-${n}`);
    if (
      p.x >= r.x - reach &&
      p.x < r.x + r.width + reach &&
      p.y >= r.y - reach &&
      p.y < r.y + r.height + reach
    ) {
      return n;
    }
  }
  return null;
}

async function script(a: Act<S>): Promise<void> {
  const track = (p: Point) => {
    a.put({ preview: starAt(p, a) });
  };
  const level = (e: number, from: Point, to: Point): Point => ({
    x: from.x + (to.x - from.x) * e,
    y: from.y + (to.y - from.y) * e,
  });

  await a.wait(1000);
  a.mark("open");
  await a.moveCursor({ at: "score", x: 0.3, y: 0.6 });
  await a.wait(140);
  await a.click({ at: "score", x: 0.3, y: 0.6 });
  a.put({ open: true });
  await a.wait(650);
  await a.moveCursor({ at: "star-1", x: 0.5, y: 0.6 }, { duration: 560, onMove: track });
  await a.wait(220);
  a.mark("sweep");
  await a.moveCursor(
    { at: "star-10", x: 0.5, y: 0.6 },
    { duration: 1500, path: level, onMove: track },
  );
  await a.wait(320);
  await a.moveCursor({ at: `star-${PICK}`, x: 0.5, y: 0.6 }, { duration: 360, onMove: track });
  await a.wait(260);
  a.mark("score");
  await a.click({ at: `star-${PICK}`, x: 0.5, y: 0.6 });
  a.put({ score: PICK });
  await a.wait(500);
  await a.moveCursor("rest", { duration: 800, onMove: track });
  await a.wait(2600);
}

function Thumb({ src }: { readonly src: string }): ReactNode {
  return (
    <span className={`mk-thumb ${cls("thumb")}`}>
      <img src={src} alt="" draggable={false} />
    </span>
  );
}

function Check(): ReactNode {
  return (
    <span className={cls("cell-check")}>
      <span className={cls("check")} />
    </span>
  );
}

function QuietRow({ row }: { readonly row: Row }): ReactNode {
  return (
    <div className={cls("row")}>
      <Check />
      <span className={`${cls("cell")} ${cls("item")}`}>
        <Thumb src={row.src} />
        <span className={cls("lines")}>
          <span className={cls("title")}>{row.title}</span>
          <span className={cls("category")} style={{ color: getCategoryColor(row.category) }}>
            {row.category}
          </span>
        </span>
      </span>
      <span className={`${cls("cell")} ${cls("col-scale")}`}>{row.scale}</span>
      <span className={`${cls("cell")} ${cls("num")} ${cls("col-count")}`}>{row.count}</span>
      <span className={`${cls("cell")} ${cls("num")}`}>
        {row.score || <span className={cls("dash")}>—</span>}
      </span>
      <span className={`${cls("cell")} ${cls("col-shop")}`}>{row.shop}</span>
    </div>
  );
}

function CellValue({ score }: { readonly score: number }): ReactNode {
  const scored = score > 0;
  return (
    <span className={cls("value")} data-scored={scored || undefined}>
      <span className={cls("dash")}>—</span>
      <span className={cls("number")}>{scored ? score.toFixed(1) : PICK.toFixed(1)}</span>
    </span>
  );
}

function Stars({ shown }: { readonly shown: number }): ReactNode {
  return (
    <span className={cls("stars")}>
      {STARS.map((n) => (
        <span key={n} className={cls("star")} data-target={`star-${n}`} data-cursor="hand">
          <HugeiconsIcon icon={StarIcon} size={20} className={cls("star-empty")} />
          <span className={cls("star-fill")} data-on={shown >= n || undefined}>
            <HugeiconsIcon icon={StarIcon} size={20} />
          </span>
        </span>
      ))}
    </span>
  );
}

export function ScoreCloseupDemo({ theme }: DemoProps): ReactNode {
  return (
    <Stage<S>
      width={960}
      height={440}
      compact={{ below: 760, width: 358, height: 400 }}
      initial={initial}
      poster={poster}
      script={script}
      play="once"
      theme={theme}
      cursor={{ at: { wide: "rest", compact: "rest" }, style: "large" }}
      className="look-myakiba mk-score-closeup"
    >
      {(s) => {
        const shown = s.preview ?? s.score;
        return (
          <>
            <div className={cls("zoom")}>
              <Window className={cls("window")}>
                <div className={cls("body")}>
                  <div className={`${cls("row")} ${cls("head")}`}>
                    <Check />
                    <span className={cls("cell")}>Item</span>
                    <span className={`${cls("cell")} ${cls("col-scale")}`}>Scale</span>
                    <span className={`${cls("cell")} ${cls("num")} ${cls("col-count")}`}>
                      Count
                    </span>
                    <span className={`${cls("cell")} ${cls("num")}`}>Score</span>
                    <span className={`${cls("cell")} ${cls("col-shop")}`}>Shop</span>
                  </div>

                  <QuietRow row={ABOVE} />

                  <div className={cls("row")} data-target="row">
                    <Check />
                    <span className={`${cls("cell")} ${cls("item")}`}>
                      <Thumb src={MIKU_V3.src} />
                      <span className={cls("lines")}>
                        <span className={cls("title")}>{MIKU_V3.title}</span>
                        <span
                          className={cls("category")}
                          style={{ color: getCategoryColor(MIKU_V3.category) }}
                        >
                          {MIKU_V3.category}
                        </span>
                      </span>
                    </span>
                    <span className={`${cls("cell")} ${cls("col-scale")}`}>1/4</span>
                    <span className={`${cls("cell")} ${cls("num")} ${cls("col-count")}`}>1</span>
                    <span className={`${cls("cell")} ${cls("num")}`}>
                      <span
                        className={cls("trigger")}
                        data-target="score"
                        data-open={s.open || undefined}
                      >
                        <CellValue score={s.score} />
                      </span>
                    </span>
                    <span className={`${cls("cell")} ${cls("col-shop")}`}>AmiAmi</span>
                  </div>

                  {BELOW.map((row) => (
                    <QuietRow key={row.src} row={row} />
                  ))}
                </div>
              </Window>
            </div>

            <div className={`${cls("zoom")} ${cls("over")}`}>
              <Popover show={s.open} origin="top" className={cls("popover")}>
                <span className={cls("label")}>Score</span>
                <span className={cls("rating")}>
                  <Stars shown={shown} />
                  <span className={cls("preview")}>
                    <Roll align="start" stagger={20}>
                      {shown.toFixed(1)}
                    </Roll>
                  </span>
                </span>
              </Popover>
              <span className={cls("rest")} data-target="rest" aria-hidden />
            </div>
          </>
        );
      }}
    </Stage>
  );
}
