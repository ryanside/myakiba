import { addMonths, format } from "date-fns";
import { useMemo } from "react";
import { Stage } from "@/components/stageshow/kit";
import type { Act } from "@/components/stageshow/kit";
import { cn } from "@/lib/utils";
import type { DemoProps } from "../demo-props";
import "./wishlist.css";

// The Wishlist as a phone shows it, in its grid view: each item's category,
// title, price and release date. The pointer goes through the page's three
// release filters.

const FILTERS = ["All", "Upcoming", "Released"] as const;
type Filter = (typeof FILTERS)[number];

type S = { readonly filter: Filter };

type Item = {
  readonly image: string;
  readonly category: "Prepainted" | "Plushes";
  readonly title: string;
  readonly price: string;
  /** Months from now to its release */
  readonly months: number;
};

const ITEMS: readonly Item[] = [
  {
    image: "/example-item2.webp",
    category: "Prepainted",
    title: "Aoi Shirase 1/7 Scale",
    price: "$189.99",
    months: 3,
  },
  {
    image: "/example-item6.webp",
    category: "Prepainted",
    title: "Hikari Seraph 1/7 Scale",
    price: "$264.00",
    months: -4,
  },
  {
    image: "/example-item7.webp",
    category: "Prepainted",
    title: "Sui Wings 1/8 Scale",
    price: "$158.00",
    months: 7,
  },
  {
    image: "/example-item3.webp",
    category: "Plushes",
    title: "Kiri Plush",
    price: "$32.00",
    months: -2,
  },
  {
    image: "/example-item4.webp",
    category: "Prepainted",
    title: "Plum Garden 1/7 Scale",
    price: "$205.00",
    months: 9,
  },
  {
    image: "/example-item5.webp",
    category: "Prepainted",
    title: "Rei Workshop 1/8 Scale",
    price: "$176.00",
    months: -7,
  },
];

const COUNT = { All: 24, Upcoming: 15, Released: 9 } as const satisfies Record<Filter, number>;

const SHOWN = {
  All: ITEMS,
  Upcoming: ITEMS.filter(({ months }) => months > 0),
  Released: ITEMS.filter(({ months }) => months < 0),
} as const satisfies Record<Filter, readonly Item[]>;

const REST = { x: 356, y: 68 };
const initial: S = { filter: "All" };

async function script(a: Act<S>): Promise<void> {
  await a.wait(1400);
  for (const filter of ["Upcoming", "Released", "All"] as const) {
    a.mark(filter);
    await a.moveCursor({ at: `filter-${filter}`, x: 0.6, y: 0.62 }, { duration: 650 });
    await a.wait(140);
    await a.click();
    a.put({ filter });
    await a.wait(filter === "All" ? 500 : 2200);
  }
  await a.moveCursor(REST, { duration: 650 });
  await a.wait(1200);
}

function Card({ item, now }: { readonly item: Item; readonly now: Date }) {
  const release = format(addMonths(now, item.months), "MMM yyyy");
  return (
    <div className="flex min-w-0 animate-data-in flex-col">
      <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-muted after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-(--image-edge)">
        <img
          src={item.image}
          alt=""
          draggable={false}
          className="size-full object-cover object-[50%_30%]"
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5 px-1.5 pt-3 pb-1.5">
        <span
          className="text-xs leading-4 font-medium"
          style={{ color: `var(--category-${item.category.toLowerCase()})` }}
        >
          {item.category}
        </span>
        <span className="line-clamp-2 min-h-10 text-sm leading-5 font-medium text-pretty">
          {item.title}
        </span>
        <span className="flex min-w-0 flex-col gap-1 pt-2">
          <span className="text-sm leading-5 font-medium tabular-nums">{item.price}</span>
          <span className="truncate text-xs leading-4 text-muted-foreground tabular-nums">
            {item.months > 0 ? "Releases" : "Released"} {release}
          </span>
        </span>
      </div>
    </div>
  );
}

export function WishlistDemo({ theme }: DemoProps) {
  const now = useMemo(() => new Date(), []);
  return (
    <Stage<S>
      width={416}
      height={465}
      theme={theme}
      play="loop"
      initial={initial}
      poster={initial}
      script={script}
      cursor={{ at: REST }}
      className="look-myakiba mk-wishlist"
    >
      {({ filter }) => (
        <div className="ss-window mk-wishlist-panel" data-crop>
          <div className="mk-wishlist-page text-foreground">
            <div className="flex items-baseline gap-3">
              <span className="text-xl font-medium tracking-tight">Wishlist</span>
              <span className="text-base text-muted-foreground tabular-nums">
                {COUNT[filter]} Items
              </span>
            </div>
            <div className="mt-2 flex w-fit items-center gap-0.5 rounded-full bg-muted p-0.5">
              {FILTERS.map((name) => (
                <span
                  key={name}
                  data-target={`filter-${name}`}
                  className={cn(
                    "inline-flex h-7 items-center rounded-full px-3 text-sm font-medium text-muted-foreground",
                    name === filter && "bg-background text-foreground shadow-xs dark:bg-input",
                  )}
                >
                  {name}
                </span>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-8">
              {SHOWN[filter].map((item) => (
                <Card key={`${filter}-${item.title}`} item={item} now={now} />
              ))}
            </div>
          </div>
        </div>
      )}
    </Stage>
  );
}
