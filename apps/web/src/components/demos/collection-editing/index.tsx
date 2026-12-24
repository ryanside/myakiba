import type { CSSProperties, ReactNode } from "react";
import { DragDropVerticalIcon, PinOffIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Menu, Popover, Stage, Window } from "@/components/stageshow/kit";
import type { Act, Layout, Rect } from "@/components/stageshow/kit";
import {
  ExpandIcon,
  MoveLeftIcon,
  MoveRightIcon,
  PinLeftIcon,
  PinRightIcon,
  SortAscendingIcon,
  SortDescendingIcon,
  UnsortedIcon,
} from "@/lib/icons";
import type { DemoProps } from "../demo-props";
import "./collection-editing.css";

// The Collection table, edited in place: a price is typed into its cell, a
// shop is picked from its suggestions, the Item column is dragged narrower so
// more columns fit, then pinned, so the pictures stay as the table scrolls.

type Cell = "price" | "shop";

type S = {
  readonly editing: Cell | null;
  readonly price: string;
  readonly shop: string;
  readonly savedPrice: boolean;
  readonly savedShop: boolean;
  /** How wide the Item column has been dragged */
  readonly itemWidth: number;
  readonly resizing: boolean;
  readonly menu: boolean;
  readonly pinned: boolean;
  /** How far the table has scrolled sideways */
  readonly scroll: number;
};

const ITEM_WIDE = 280;
const ITEM_NARROW = 208;
const SCROLL = 278;

const initial: S = {
  editing: null,
  price: "",
  shop: "",
  savedPrice: false,
  savedShop: false,
  itemWidth: ITEM_WIDE,
  resizing: false,
  menu: false,
  pinned: false,
  scroll: 0,
};
const poster: S = {
  ...initial,
  savedPrice: true,
  savedShop: true,
  itemWidth: ITEM_NARROW,
  pinned: true,
};

const PRICE = "$162.70";
const SHOP = "Kumo Hobby";
const SUBJECT = 1;

type Row = {
  readonly title: string;
  readonly category: "Prepainted" | "Plushes" | "Books";
  readonly image: string;
  readonly count: number;
  readonly shop: string;
  readonly order: string;
  readonly price: string;
  readonly release: string;
  readonly ordered: string;
  readonly paid: string;
  readonly shipped: string;
  readonly collected: string;
};

const ROWS: readonly Row[] = [
  {
    title: "Akari Labcoat 1/7 Scale",
    category: "Prepainted",
    image: "5",
    count: 1,
    shop: "Lantern Figures",
    order: "Summer figures",
    price: "$249.00",
    release: "Aug 2026",
    ordered: "03/02/2026",
    paid: "07/14/2026",
    shipped: "08/30/2026",
    collected: "09/06/2026",
  },
  {
    title: "Hanami 1/7 Scale",
    category: "Prepainted",
    image: "4",
    count: 1,
    shop: "",
    order: "Spring preorders",
    price: "",
    release: "May 2026",
    ordered: "11/18/2025",
    paid: "11/18/2025",
    shipped: "06/02/2026",
    collected: "06/11/2026",
  },
  {
    title: "Momo Plush",
    category: "Plushes",
    image: "3",
    count: 2,
    shop: "Kumo Hobby",
    order: "Spring preorders",
    price: "$34.50",
    release: "Apr 2026",
    ordered: "11/18/2025",
    paid: "11/18/2025",
    shipped: "06/02/2026",
    collected: "06/11/2026",
  },
  {
    title: "Hoshino Aria 1/7 Scale",
    category: "Prepainted",
    image: "6",
    count: 1,
    shop: "Lantern Figures",
    order: "Summer figures",
    price: "$189.00",
    release: "Aug 2026",
    ordered: "03/02/2026",
    paid: "07/14/2026",
    shipped: "08/30/2026",
    collected: "09/06/2026",
  },
  {
    title: "Sora 1/4 Scale",
    category: "Prepainted",
    image: "2",
    count: 1,
    shop: "Kumo Hobby",
    order: "Spring preorders",
    price: "$289.00",
    release: "May 2026",
    ordered: "11/18/2025",
    paid: "11/18/2025",
    shipped: "06/02/2026",
    collected: "06/11/2026",
  },
  {
    title: "Kaze Fairy 1/7 Scale",
    category: "Prepainted",
    image: "7",
    count: 1,
    shop: "Lantern Figures",
    order: "Summer figures",
    price: "$142.80",
    release: "Jul 2026",
    ordered: "03/02/2026",
    paid: "07/14/2026",
    shipped: "08/30/2026",
    collected: "09/06/2026",
  },
  {
    title: "Art Works 2004-2010",
    category: "Books",
    image: "1",
    count: 1,
    shop: "Tsuki Books",
    order: "",
    price: "$28.20",
    release: "Oct 2010",
    ordered: "",
    paid: "01/20/2026",
    shipped: "",
    collected: "01/20/2026",
  },
];

const CATEGORY_COLOR = {
  Prepainted: "var(--category-prepainted)",
  Plushes: "var(--category-plushes, var(--muted-foreground))",
  Books: "var(--category-books, var(--muted-foreground))",
} as const;

type Column =
  | "check"
  | "item"
  | "count"
  | "shop"
  | "order"
  | "price"
  | "release"
  | "ordered"
  | "paid"
  | "shipped"
  | "collected";

const HEADS = {
  check: "",
  item: "Item",
  count: "Count",
  shop: "Shop",
  order: "Order",
  price: "Price",
  release: "Release",
  ordered: "Order Date",
  paid: "Payment Date",
  shipped: "Shipping Date",
  collected: "Collected",
} as const satisfies Record<Column, string>;

const NUMERIC: ReadonlySet<Column> = new Set(["count", "price"]);

const COLUMNS = {
  wide: [
    ["check", 36],
    ["item", ITEM_WIDE],
    ["price", 104],
    ["shop", 150],
    ["count", 88],
    ["order", 152],
    ["release", 108],
    ["ordered", 118],
    ["paid", 124],
    ["shipped", 124],
    ["collected", 118],
  ],
  compact: [
    ["item", 176],
    ["price", 88],
    ["shop", 130],
  ],
} as const satisfies Record<Layout, readonly (readonly [Column, number])[]>;

type Place = { readonly left: number; readonly width: number; readonly pinned: boolean };

function places(s: S, layout: Layout): ReadonlyMap<Column, Place> {
  const out = new Map<Column, Place>();
  const itemWidth = layout === "wide" ? s.itemWidth : COLUMNS.compact[0][1];
  if (s.pinned) out.set("item", { left: 0, width: itemWidth + 12, pinned: true });
  let left = (s.pinned ? itemWidth + 12 : 12) - s.scroll;
  for (const [column, size] of COLUMNS[layout]) {
    if (column === "item" && s.pinned) continue;
    const width = column === "item" ? itemWidth : size;
    out.set(column, { left, width, pinned: false });
    left += width;
  }
  return out;
}

const cls = (name: string) => `mk-collection-editing-${name}`;

const REST = { wide: { x: 640, y: 372 }, compact: { x: 200, y: 366 } } as const;

async function script(a: Act<S>): Promise<void> {
  await a.wait(900);
  a.mark("price");
  await a.moveCursor({ at: "price", x: 0.6, y: 0.62 });
  await a.wait(140);
  await a.click();
  a.put({ editing: "price" });
  await a.wait(320);
  await a.type("price", "162.70", { interval: 95 });
  await a.wait(320);
  // Enter saves, and the cell shows it at once
  a.put({ editing: null, savedPrice: true });
  await a.wait(620);

  a.mark("shop");
  await a.moveCursor({ at: "shop", x: 0.5, y: 0.62 }, { duration: 520 });
  await a.wait(120);
  await a.click();
  a.put({ editing: "shop" });
  await a.wait(300);
  await a.type("shop", "Ku", { interval: 130 });
  await a.wait(360);
  await a.moveCursor({ at: "suggestion", x: 0.5, y: 0.6 }, { duration: 380 });
  await a.wait(140);
  await a.click();
  a.put({ editing: null, savedShop: true });
  await a.wait(700);

  if (a.layout === "wide") {
    a.mark("resize");
    await a.moveCursor({ at: "resize", x: 0.5, y: 0.6 }, { duration: 620 });
    await a.wait(120);
    a.put({ resizing: true });
    const { x, y } = a.rect("resize");
    await a.drag(
      { x: x + 8 - (ITEM_WIDE - ITEM_NARROW), y: y + 21 },
      (at, from) => {
        a.put({ itemWidth: Math.max(ITEM_NARROW, Math.min(ITEM_WIDE, ITEM_WIDE + at.x - from.x)) });
      },
      { duration: 900 },
    );
    a.put({ resizing: false, itemWidth: ITEM_NARROW });
    await a.wait(520);

    a.mark("pin");
    await a.moveCursor({ at: "head-item", x: 0.6, y: 0.6 }, { duration: 460 });
    await a.wait(120);
    await a.click();
    a.put({ menu: true });
    await a.wait(480);
    await a.moveCursor({ at: "menu-pin-left", x: 0.62, y: 0.6 }, { duration: 420 });
    await a.wait(180);
    await a.click();
    a.put({ menu: false });
    await a.wait(90);
    a.put({ pinned: true });
    await a.wait(300);
    await a.moveCursor(REST.wide, { duration: 640 });
    a.mark("scroll");
    await a.wait(200);
    a.put({ scroll: SCROLL });
    await a.wait(2600);
    // It rests where the prices show
    a.put({ scroll: 0 });
    await a.wait(1200);
    return;
  }
  await a.moveCursor(REST[a.layout], { duration: 760 });
  await a.wait(2600);
}

function Empty(): ReactNode {
  return <span className={cls("empty")}>—</span>;
}

/** A cell the table edits in place: its value, or its field while it is being typed in. */
function EditableCell({
  s,
  cell,
  saved,
  value,
  prefix = "",
}: {
  readonly s: S;
  readonly cell: Cell;
  readonly saved: boolean;
  readonly value: string;
  readonly prefix?: string;
}): ReactNode {
  const editing = s.editing === cell;
  const draft = s[cell];
  const shown = saved ? <span className={cls("saved")}>{value}</span> : <Empty />;
  return (
    <span
      className={cls("trigger")}
      data-target={cell}
      data-cursor={cell === "shop" || editing ? "ibeam" : undefined}
      data-editing={editing || undefined}
    >
      {editing ? (
        <>
          {draft === "" ? "" : `${prefix}${draft}`}
          <span key={draft} className={cls("caret")} />
        </>
      ) : (
        shown
      )}
    </span>
  );
}

function CellValue({
  s,
  row,
  column,
  subject,
}: {
  readonly s: S;
  readonly row: Row;
  readonly column: Column;
  readonly subject: boolean;
}): ReactNode {
  switch (column) {
    case "check":
      return <span className={cls("check")} />;
    case "item":
      return (
        <>
          <span className={cls("thumb")}>
            <img src={`/example-item${row.image}.webp`} alt="" draggable={false} />
          </span>
          <span className={cls("lines")}>
            <span className={cls("title")}>{row.title}</span>
            <span className={cls("category")} style={{ color: CATEGORY_COLOR[row.category] }}>
              {row.category}
            </span>
          </span>
        </>
      );
    case "price":
      return subject ? (
        <EditableCell s={s} cell="price" saved={s.savedPrice} value={PRICE} prefix="$" />
      ) : (
        <span className={cls("strong")}>{row.price}</span>
      );
    case "shop":
      return subject ? (
        <EditableCell s={s} cell="shop" saved={s.savedShop} value={SHOP} />
      ) : (
        <span className={cls("clip")}>{row.shop}</span>
      );
    default: {
      const value = String(row[column]);
      return value === "" ? <Empty /> : <span className={cls("clip")}>{value}</span>;
    }
  }
}

const style = ({ left, width }: Place): CSSProperties => ({ left, width });

function HeadCell({
  s,
  column,
  place,
}: {
  readonly s: S;
  readonly column: Column;
  readonly place: Place;
}): ReactNode {
  if (column === "check") {
    return (
      <span className={cls("cell")} style={style(place)}>
        <span className={cls("check")} />
      </span>
    );
  }
  return (
    <span
      className={cls("cell")}
      data-num={NUMERIC.has(column) || undefined}
      data-pinned={place.pinned || undefined}
      style={style(place)}
    >
      <span
        className={cls("head-button")}
        data-target={`head-${column}`}
        data-open={(column === "item" && s.menu) || undefined}
      >
        {HEADS[column]}
        {column === "order" ? null : (
          <HugeiconsIcon icon={UnsortedIcon} size={13} strokeWidth={2} />
        )}
      </span>
      {place.pinned ? <HugeiconsIcon icon={PinOffIcon} size={14} strokeWidth={2} /> : null}
      {column === "item" ? (
        <span
          className={cls("resize")}
          data-target="resize"
          data-cursor="resize-ew"
          data-on={s.resizing || undefined}
        />
      ) : null}
    </span>
  );
}

const MENU = [
  { key: "asc", label: "Asc", icon: SortAscendingIcon },
  { key: "desc", label: "Desc", icon: SortDescendingIcon },
  { key: "pin-left", label: "Pin to left", icon: PinLeftIcon },
  { key: "pin-right", label: "Pin to right", icon: PinRightIcon },
  { key: "move-left", label: "Move to Left", icon: MoveLeftIcon },
  { key: "move-right", label: "Move to Right", icon: MoveRightIcon },
  { key: "columns", label: "Columns", icon: DragDropVerticalIcon },
] as const;

function ColumnMenu({ s, head }: { readonly s: S; readonly head: Rect }): ReactNode {
  return (
    <Popover
      show={s.menu}
      origin="top left"
      className={cls("menu-pop")}
      style={{ left: head.x, top: head.y + head.height + 4, width: 160 }}
    >
      <Menu
        className={cls("menu")}
        targets={MENU.map(({ key }) => `menu-${key}`)}
        items={MENU.map(({ key, label, icon }) => (
          <span key={key} className={cls("menu-item")}>
            <HugeiconsIcon icon={icon} size={14} strokeWidth={2} />
            <span>{label}</span>
            {key === "columns" ? (
              <HugeiconsIcon icon={ExpandIcon} size={14} strokeWidth={2} className={cls("sub")} />
            ) : null}
          </span>
        ))}
      />
    </Popover>
  );
}

export function CollectionEditingDemo({ theme }: DemoProps): ReactNode {
  return (
    <Stage<S>
      width={960}
      height={470}
      compact={{ below: 560, width: 358, height: 400 }}
      initial={initial}
      poster={poster}
      script={script}
      play="once"
      theme={theme}
      cursor={{ at: REST }}
      className="look-myakiba mk-collection-editing"
    >
      {(s, rect, layout) => {
        const at = places(layout === "wide" ? s : { ...s, pinned: false, scroll: 0 }, layout);
        const shop = rect("shop");
        return (
          <>
            <Window className={cls("window")}>
              <div
                className={cls("body")}
                data-resizing={s.resizing || undefined}
                data-scrolled={s.scroll > 0 || undefined}
              >
                <div className={`${cls("row")} ${cls("head")}`}>
                  {[...at].map(([column, place]) => (
                    <HeadCell key={column} s={s} column={column} place={place} />
                  ))}
                </div>
                {ROWS.map((row, i) => (
                  <div key={row.title} className={cls("row")}>
                    {[...at].map(([column, place]) => (
                      <span
                        key={column}
                        className={cls("cell")}
                        data-num={NUMERIC.has(column) || undefined}
                        data-pinned={place.pinned || undefined}
                        data-item={column === "item" || undefined}
                        style={style(place)}
                      >
                        <CellValue s={s} row={row} column={column} subject={i === SUBJECT} />
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </Window>

            <Popover
              show={s.editing === "shop" && s.shop !== ""}
              origin="top left"
              className={cls("suggest")}
              style={{
                left: shop.x,
                top: shop.y + shop.height + 4,
                width: Math.max(144, shop.width),
              }}
            >
              <Menu
                className={cls("menu")}
                targets={["suggestion"]}
                items={[<span key="kumo">{SHOP}</span>]}
              />
            </Popover>
            <ColumnMenu s={s} head={rect("head-item")} />
          </>
        );
      }}
    </Stage>
  );
}
