import { HugeiconsIcon } from "@hugeicons/react";
import Search01Icon from "@hugeicons/core-free-icons/Search01Icon";
import { usd } from "@/components/showcase/screens/expenses-panel";
import { Count, Popover, Stage, Window } from "@/components/stageshow/kit";
import type { Act, Layout, Rect } from "@/components/stageshow/kit";
import { Expand, OrderTitle, Paid, Sidebar, StatusValue } from "../app-parts";
import type { DemoProps } from "../demo-props";
import { KURISU, MADOKA, MIKU_RACING, MIKU_SHAOHUA, MIKU_V3, SAYA, SOEJIMA, TETO } from "../items";
import "./customs-fees.css";

type Field = "duties" | "tariffs";

type S = {
  readonly open: boolean;
  readonly focus: Field | null;
  readonly sel: Field | null;
  readonly duties: string;
  readonly tariffs: string;
  readonly saved: boolean;
  readonly wash: boolean;
  readonly cardHasFees: boolean;
  readonly compactCardShown: boolean;
};

const ADDED = { duties: 1840, tariffs: 3200 } as const;

const ORDER = {
  title: "Autumn preorders",
  items: 2,
  images: [MADOKA.src, MIKU_SHAOHUA.src],
  itemSpend: MADOKA.cents + MIKU_SHAOHUA.cents,
  shipping: 3850,
  taxes: 2966,
};
const ORDER_TOTAL = ORDER.itemSpend + ORDER.shipping + ORDER.taxes;

const PRESET = new Map<string, number>([
  ["shipping", ORDER.shipping],
  ["taxes", ORDER.taxes],
]);
const ADDED_BY_KEY = new Map<string, number>(Object.entries(ADDED));

const BEFORE = [
  { key: "orderItems", label: "Order Items", cents: 94_820, color: "var(--chart-1)" },
  { key: "shipping", label: "Shipping", cents: 9640, color: "var(--chart-2)" },
  { key: "taxes", label: "Taxes", cents: 6842, color: "var(--chart-3)" },
  { key: "duties", label: "Duties", cents: 3260, color: "var(--chart-4)" },
  { key: "tariffs", label: "Tariffs", cents: 2750, color: "var(--chart-5)" },
] as const;

type Status = "Ordered" | "Shipped" | "Owned";

const ROWS: readonly {
  readonly title: string;
  readonly items: number;
  readonly total: number;
  readonly status: Status;
  readonly paid: boolean;
  readonly images: readonly string[];
}[] = [
  {
    title: "Winter scale figures",
    items: 2,
    total: 41_580,
    status: "Ordered",
    paid: false,
    images: [KURISU.src, SAYA.src],
  },
  {
    title: "Soejima art book + Teto",
    items: 2,
    total: 7120,
    status: "Owned",
    paid: true,
    images: [SOEJIMA.src, TETO.src],
  },
  {
    title: "Summer haul",
    items: 3,
    total: 61_100,
    status: "Ordered",
    paid: true,
    images: [TETO.src, MIKU_V3.src, KURISU.src],
  },
];

const BELOW: readonly (typeof ROWS)[number][] = [
  {
    title: "Racing Miku",
    items: 1,
    total: 7400,
    status: "Ordered",
    paid: false,
    images: [MIKU_RACING.src],
  },
];

const FEES: readonly { readonly name: string; readonly label: string }[] = [
  { name: "shipping", label: "Shipping" },
  { name: "taxes", label: "Taxes" },
  { name: "duties", label: "Duties" },
  { name: "tariffs", label: "Tariffs" },
  { name: "misc", label: "Miscellaneous" },
];

const initial: S = {
  open: false,
  focus: null,
  sel: null,
  duties: "0.00",
  tariffs: "0.00",
  saved: false,
  wash: false,
  cardHasFees: false,
  compactCardShown: false,
};

const poster: S = {
  ...initial,
  duties: "18.40",
  tariffs: "32.00",
  saved: true,
  wash: true,
  cardHasFees: true,
  compactCardShown: true,
};

const cls = (name: string) => `mk-customs-fees-${name}`;

const tenths = (n: number) => `${(n / 10).toFixed(1)}%`;

const POPOVER_WIDTH = 288;
const GUTTER = 24;

function placement(trigger: Rect, layout: Layout) {
  const stageWidth = layout === "compact" ? 358 : 960;
  const stageHeight = layout === "compact" ? 400 : 440;
  const left =
    layout === "compact"
      ? (stageWidth - POPOVER_WIDTH) / 2
      : Math.min(trigger.x, stageWidth - GUTTER - 12 - POPOVER_WIDTH);
  return { left, bottom: stageHeight - trigger.y + 4, width: POPOVER_WIDTH };
}

async function enter(a: Act<S>, field: Field, typed: string) {
  await a.moveCursor({ at: `fee-${field}`, x: 0.66, y: 0.58 }, { duration: 560 });
  await a.wait(160);
  await a.click(undefined, { double: true });
  a.setWithoutWaiting({ focus: field, sel: field });
  await a.wait(420);
  a.setWithoutWaiting({ sel: null });
  await a.type(field, typed, { interval: 115 });
  await a.wait(380);
}

async function script(a: Act<S>) {
  await a.wait(900);
  await a.moveCursor({ at: "total", x: 0.32, y: 0.55 });
  await a.wait(180);
  await a.click();
  a.setWithoutWaiting({ open: true });
  await a.wait(700);

  await enter(a, "duties", "18.40");
  await enter(a, "tariffs", "32.00");

  await a.moveCursor({ at: "save", x: 0.9, y: 0.72 }, { duration: 460 });
  await a.wait(160);
  await a.click();
  a.setWithoutWaiting({ open: false, focus: null, saved: true, wash: true });
  const away = a.moveCursor("rest", { duration: 760 });
  await a.wait(1000);
  a.setWithoutWaiting({ wash: false });

  if (a.layout === "compact") {
    a.setWithoutWaiting({ compactCardShown: true });
    await a.wait(1000);
  } else {
    await a.wait(200);
  }
  a.setWithoutWaiting({ cardHasFees: true });
  await away;
  await a.wait(2800);
}

function OrderRow({ row }: { readonly row: (typeof ROWS)[number] }) {
  return (
    <div className={`${cls("row")} ${cls("other")}`}>
      <Expand />
      <span className="mk-app-cell">
        <OrderTitle title={row.title} images={row.images} />
      </span>
      <span className={`mk-app-cell ${cls("num")} ${cls("col-items")}`}>{row.items}</span>
      <span className={`mk-app-cell ${cls("num")}`}>{usd(row.total)}</span>
      <span className={`mk-app-cell ${cls("col-status")}`}>
        <StatusValue status={row.status} />
      </span>
      <Paid paid={row.paid} />
    </div>
  );
}

function FeeInput({
  s,
  name,
  label,
}: {
  readonly s: S;
  readonly name: string;
  readonly label: string;
}) {
  const field: Field | null = name === "duties" || name === "tariffs" ? name : null;
  const preset = PRESET.get(name) ?? 0;
  const focused = field !== null && s.focus === field;
  const selected = field !== null && s.sel === field;
  const value = field === null ? (preset / 100).toFixed(2) : s[field];
  return (
    <div className={cls("fee")}>
      <span className={cls("fee-label")}>{label}</span>
      <span
        className={cls("input")}
        data-target={field ? `fee-${field}` : undefined}
        data-cursor="ibeam"
        data-focus={focused || undefined}
      >
        <span className={cls("input-text")} data-typing={field ? "" : undefined}>
          {value === "" ? null : (
            <>
              $
              <span className={cls("sel")} data-on={selected || undefined}>
                {value}
              </span>
            </>
          )}
        </span>
        {focused ? (
          <span className={cls("caret")} data-hide={selected || undefined} key={value} />
        ) : null}
      </span>
    </div>
  );
}

function FeesPopover({
  s,
  trigger,
  layout,
}: {
  readonly s: S;
  readonly trigger: Rect;
  readonly layout: Layout;
}) {
  const place = placement(trigger, layout);
  return (
    <Popover
      show={s.open}
      origin="bottom left"
      className={cls("popover")}
      style={{ left: place.left, bottom: place.bottom, width: place.width }}
    >
      <div className={cls("pop-head")}>
        <span className={cls("pop-title")}>Fees & Charges</span>
        <span className={cls("pop-desc")}>Expand order to edit item prices</span>
      </div>
      <div className={cls("fees")}>
        {FEES.map((fee) => (
          <FeeInput key={fee.name} s={s} name={fee.name} label={fee.label} />
        ))}
      </div>
      <div className={cls("pop-foot")}>
        <span className={cls("btn")}>Cancel</span>
        <span className={`${cls("btn")} ${cls("btn-primary")}`} data-target="save">
          Save
        </span>
      </div>
    </Popover>
  );
}

function SpendCard({ s, shown }: { readonly s: S; readonly shown: boolean }) {
  const lines = BEFORE.map((line) => {
    const added = s.cardHasFees ? (ADDED_BY_KEY.get(line.key) ?? 0) : 0;
    return { ...line, cents: line.cents + added };
  });
  const spend = lines.reduce((sum, line) => sum + line.cents, 0);
  return (
    <div className={`${cls("card")} mk-steady-text`} data-show={shown || undefined}>
      <div className={cls("card-title")}>Spend by cost type</div>
      <div className={cls("stack")}>
        {lines.map((line) => (
          <span
            key={line.key}
            className={cls("segment")}
            style={{
              width: `${Math.max(3, (line.cents / spend) * 100)}%`,
              background: line.color,
            }}
          />
        ))}
      </div>
      <div className={cls("legend")}>
        {lines.map((line) => (
          <div key={line.key} className={cls("line")}>
            <span className={cls("marker")} style={{ background: line.color }} />
            <span className={cls("line-label")}>{line.label}</span>
            <Count
              className={cls("line-pct")}
              value={Math.round((line.cents * 1000) / spend)}
              format={tenths}
              duration={800}
            />
            <Count className={cls("line-value")} value={line.cents} format={usd} duration={900} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function CustomsFeesDemo({ theme }: DemoProps) {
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
      cursor={{ at: { wide: "rest", compact: "rest" } }}
      className="look-myakiba mk-customs-fees"
    >
      {(s, rect, layout) => {
        const compact = layout === "compact";
        const total = ORDER_TOTAL + (s.saved ? ADDED.duties + ADDED.tariffs : 0);
        return (
          <>
            <Window className={cls("window")}>
              <div className={cls("body")}>
                {compact ? null : <Sidebar />}
                <div className={cls("page")}>
                  {compact ? null : <div className={cls("title")}>Orders</div>}
                  <div className={cls("toolbar")}>
                    <span className={cls("search")}>
                      <HugeiconsIcon icon={Search01Icon} size={16} strokeWidth={1.5} />
                      Search
                    </span>
                    <span className={cls("filter")}>Filters</span>
                    <span className={`${cls("filter")} ${cls("filter-2")}`}>Sort</span>
                  </div>
                  <div className={`${cls("row")} ${cls("head")}`}>
                    <span />
                    <span className="mk-app-cell">Order</span>
                    <span className={`mk-app-cell ${cls("num")} ${cls("col-items")}`}>Items</span>
                    <span className={`mk-app-cell ${cls("num")}`}>Total</span>
                    <span className={`mk-app-cell ${cls("col-status")}`}>Status</span>
                    <span className="mk-app-cell mk-app-paid">Paid</span>
                  </div>
                  {ROWS.map((row) => (
                    <OrderRow key={row.title} row={row} />
                  ))}
                  <div className={`${cls("row")} ${cls("subject")}`}>
                    <Expand />
                    <span className="mk-app-cell">
                      <OrderTitle title={ORDER.title} images={ORDER.images} />
                    </span>
                    <span className={`mk-app-cell ${cls("num")} ${cls("col-items")}`}>
                      {ORDER.items}
                    </span>
                    <span className={`mk-app-cell ${cls("num")}`}>
                      <span
                        className={cls("trigger")}
                        data-target="total"
                        data-open={s.open || undefined}
                        data-wash={s.wash || undefined}
                      >
                        <Count value={total} format={usd} duration={800} />
                      </span>
                    </span>
                    <span className={`mk-app-cell ${cls("col-status")}`}>
                      <StatusValue status="Shipped" />
                    </span>
                    <Paid paid />
                  </div>
                  {compact ? null : BELOW.map((row) => <OrderRow key={row.title} row={row} />)}
                </div>
              </div>
            </Window>

            <SpendCard s={s} shown={!compact || s.compactCardShown} />

            <FeesPopover s={s} trigger={rect("total")} layout={layout} />

            <span className={cls("rest")} data-target="rest" aria-hidden />
          </>
        );
      }}
    </Stage>
  );
}
