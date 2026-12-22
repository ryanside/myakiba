import { Add01Icon, PackageIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { format, setDate, startOfMonth, subDays } from "date-fns";
import { useMemo } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { Destination } from "@/components/homepage/add-sentence";
import { AppShell } from "@/components/showcase/app-shell";
import { buttonVariants } from "@/components/ui/button";
import { ExpandIcon } from "@/lib/icons";
import { cn } from "@/lib/utils";

type Category = "Prepainted" | "Plushes" | "Books" | "Music" | "Misc";

const CATEGORY_COLORS = {
  Prepainted: "var(--category-prepainted)",
  Plushes: "var(--category-plushes)",
  Books: "var(--category-books)",
  Music: "var(--category-music)",
  Misc: "var(--category-misc)",
} as const satisfies Record<Category, string>;

type Row = {
  readonly title: string;
  readonly image: string | null;
  readonly under: string;
  readonly category?: Category;
  /** One value for each of the page's columns. */
  readonly cells: readonly ReactNode[];
  /** An order's own items sit under it, one step in. */
  readonly nested?: true;
  readonly opened?: true;
};

type Column = {
  readonly label: string;
  readonly width: string;
  readonly numeric?: true;
  /** Stays when the window is as narrow as a phone. */
  readonly keeps?: true;
};

type Figure = { readonly title: string; readonly before: string; readonly after: string };

type Page = {
  readonly path: string;
  readonly title: string;
  readonly meta?: { readonly before: string; readonly after: string };
  readonly figures: readonly Figure[];
  readonly nameOfRows: string;
  readonly columns: readonly Column[];
  readonly arrivals: readonly Row[];
  readonly rows: readonly Row[];
};

type Status = "Ordered" | "Shipped" | "Owned";

const STATUS_DOT = {
  Ordered: "bg-info",
  Shipped: "bg-violet-500",
  Owned: "bg-success",
} as const satisfies Record<Status, string>;

function StatusCell({ status }: { readonly status: Status }) {
  return (
    <span className="flex items-center gap-2">
      <span className={cn("size-1.5 rounded-full", STATUS_DOT[status])} />
      {status}
    </span>
  );
}

function pagesAt(now: Date) {
  const day = (date: Date) => format(date, "MM/dd/yyyy");
  const release = (dayOfMonth: number) => day(setDate(startOfMonth(now), dayOfMonth));
  const ago = (days: number) => day(subDays(now, days));

  return {
    order: {
      path: "/orders/winter-figures",
      title: "Orders",
      figures: [
        { title: "Total orders", before: "134", after: "135" },
        { title: "Order spend", before: "$16,033.51", after: "$16,033.51" },
        { title: "Active orders", before: "28", after: "29" },
        { title: "Unpaid costs", before: "$2,556.70", after: "$3,175.79" },
      ],
      nameOfRows: "Order",
      columns: [
        { label: "Shop", width: "7.5rem" },
        { label: "Release", width: "6.5rem" },
        { label: "Status", width: "6.5rem" },
        { label: "Total", width: "5.5rem", numeric: true, keeps: true },
      ],
      arrivals: [
        {
          title: "Winter figures",
          image: null,
          under: "3 items",
          opened: true,
          cells: ["AmiAmi", release(26), <StatusCell key="s" status="Ordered" />, "$619.09"],
        },
        {
          title: "Miku V3 1/4 B-style",
          image: "/example-item2.webp",
          under: "MFC #1784203",
          category: "Prepainted",
          nested: true,
          cells: ["", release(26), <StatusCell key="s" status="Ordered" />, "$180.00"],
        },
        {
          title: "Hatsune Miku - 1/7 - Shaohua Ver. (Myethos)",
          image: "/example-item4.webp",
          under: "MFC #1491120",
          category: "Prepainted",
          nested: true,
          cells: ["", release(14), <StatusCell key="s" status="Ordered" />, "$189.99"],
        },
        {
          title: "Makise Kurisu - 1/7 - Reading Steiner",
          image: "/example-item5.webp",
          under: "MFC #1618468",
          category: "Prepainted",
          nested: true,
          cells: ["", release(18), <StatusCell key="s" status="Ordered" />, "$249.10"],
        },
      ],
      rows: [
        {
          title: "Teto plushie",
          image: "/example-item3.webp",
          under: "1 item",
          cells: ["AmiAmi", release(21), <StatusCell key="s" status="Ordered" />, "$29.33"],
        },
        {
          title: "Ultimate Madoka 1/8",
          image: "/example-item6.webp",
          under: "1 item",
          cells: ["AmiAmi", "12/25/2012", <StatusCell key="s" status="Shipped" />, "$159.86"],
        },
        {
          title: "Saya 1/7 (Wing)",
          image: "/example-item7.webp",
          under: "1 item",
          cells: ["AmiAmi", release(1), <StatusCell key="s" status="Ordered" />, "$142.80"],
        },
        {
          title: "Soejima art book (used)",
          image: "/example-item1.webp",
          under: "1 item",
          cells: ["Mandarake", "08/01/2010", <StatusCell key="s" status="Owned" />, "$51.88"],
        },
        {
          title: "BOOTH doujin haul",
          image: null,
          under: "3 items",
          cells: ["BOOTH", "—", <StatusCell key="s" status="Owned" />, "$62.88"],
        },
        {
          title: "Vocaloid CDs",
          image: null,
          under: "2 items",
          cells: ["CDJapan", release(18), <StatusCell key="s" status="Ordered" />, "$40.61"],
        },
      ],
    },
    collection: {
      path: "/collection",
      title: "Collection",
      figures: [
        { title: "Total items", before: "237", after: "238" },
        { title: "Item spend", before: "$18,227.52", after: "$18,279.40" },
        { title: "Added this month", before: "5", after: "6" },
        { title: "Average cost", before: "$76.91", after: "$76.80" },
      ],
      nameOfRows: "Item",
      columns: [
        { label: "Score", width: "4rem", numeric: true },
        { label: "Price", width: "5.5rem", numeric: true, keeps: true },
        { label: "Shop", width: "7.5rem" },
        { label: "Collected", width: "6.5rem" },
      ],
      arrivals: [
        {
          title: "Shigenori Soejima Art Works 2004-2010 (Enterbrain)",
          image: "/example-item1.webp",
          under: "MFC #43590",
          category: "Books",
          cells: ["—", "$51.88", "Mandarake", ago(0)],
        },
      ],
      rows: [
        {
          title: "Puella Magi Madoka Magica - Ultimate Madoka - 1/8",
          image: "/example-item6.webp",
          under: "MFC #98665",
          category: "Prepainted",
          cells: ["8.5", "$112.75", "AmiAmi", ago(3)],
        },
        {
          title: "Kasane Teto - Plushie (Good Smile Company)",
          image: "/example-item3.webp",
          under: "MFC #1544982",
          category: "Plushes",
          cells: ["10.0", "$29.33", "AmiAmi", ago(6)],
        },
        {
          title: "Saya no Uta - Saya - 1/7 (Wing)",
          image: "/example-item7.webp",
          under: "MFC #1583307",
          category: "Prepainted",
          cells: ["9.0", "$142.80", "AmiAmi", ago(11)],
        },
        {
          title: "Steins;Gate - Makise Kurisu - 1/7",
          image: "/example-item5.webp",
          under: "MFC #1618468",
          category: "Prepainted",
          cells: ["9.5", "$249.10", "AmiAmi", ago(19)],
        },
        {
          title: "Frieren fan book",
          image: null,
          under: "Custom",
          category: "Books",
          cells: ["—", "$12.08", "BOOTH", ago(24)],
        },
        {
          title: "Miku birthday postcard set",
          image: null,
          under: "Custom",
          category: "Misc",
          cells: ["9.0", "$16.50", "Otaku Republic", ago(41)],
        },
      ],
    },
    wishlist: {
      path: "/wishlist",
      title: "Wishlist",
      meta: { before: "14 Items", after: "15 Items" },
      figures: [],
      nameOfRows: "Item",
      columns: [
        { label: "Release", width: "7rem" },
        { label: "Price", width: "5.5rem", numeric: true, keeps: true },
      ],
      arrivals: [
        {
          title: "Kasane Teto - Plushie (Good Smile Company)",
          image: "/example-item3.webp",
          under: "MFC #1544982",
          category: "Plushes",
          cells: [release(21), "¥4,200"],
        },
      ],
      rows: [
        {
          title: "Saya no Uta - Saya - 1/7 (Wing)",
          image: "/example-item7.webp",
          under: "MFC #1583307",
          category: "Prepainted",
          cells: [release(1), "¥23,800"],
        },
        {
          title: "Vocaloid - Hatsune Miku - 1/7 - Shaohua Ver. (Myethos)",
          image: "/example-item4.webp",
          under: "MFC #1491120",
          category: "Prepainted",
          cells: [release(14), "¥29,800"],
        },
        {
          title: "Puella Magi Madoka Magica - Ultimate Madoka - 1/8",
          image: "/example-item6.webp",
          under: "MFC #98665",
          category: "Prepainted",
          cells: ["12/25/2012", "¥12,000"],
        },
        {
          title: "Vocaloid - Hatsune Miku - 1/4 - B-style V3",
          image: "/example-item2.webp",
          under: "MFC #1784203",
          category: "Prepainted",
          cells: [release(26), "¥28,000"],
        },
        {
          title: "Steins;Gate - Makise Kurisu - 1/7",
          image: "/example-item5.webp",
          under: "MFC #1618468",
          category: "Prepainted",
          cells: [release(18), "¥36,800"],
        },
        {
          title: "Magical Mirai official album",
          image: null,
          under: "Custom",
          category: "Music",
          cells: [release(11), "¥3,300"],
        },
      ],
    },
    list: {
      path: "/lists",
      title: "Top shelf",
      meta: { before: "6 items", after: "8 items" },
      figures: [],
      nameOfRows: "Item",
      columns: [
        { label: "Type", width: "9rem" },
        { label: "Price", width: "5.5rem", numeric: true, keeps: true },
      ],
      arrivals: [
        {
          title: "Puella Magi Madoka Magica - Ultimate Madoka - 1/8",
          image: "/example-item6.webp",
          under: "MFC #98665",
          category: "Prepainted",
          cells: ["Collection Item", "$112.75"],
        },
        {
          title: "Saya no Uta - Saya - 1/7 (Wing)",
          image: "/example-item7.webp",
          under: "MFC #1583307",
          category: "Prepainted",
          cells: ["Collection Item", "$142.80"],
        },
      ],
      rows: [
        {
          title: "Steins;Gate - Makise Kurisu - 1/7",
          image: "/example-item5.webp",
          under: "MFC #1618468",
          category: "Prepainted",
          cells: ["Collection Item", "$249.10"],
        },
        {
          title: "Vocaloid - Hatsune Miku - 1/4 - B-style V3",
          image: "/example-item2.webp",
          under: "MFC #1784203",
          category: "Prepainted",
          cells: ["Item", "$180.00"],
        },
        {
          title: "Shigenori Soejima Art Works 2004-2010",
          image: "/example-item1.webp",
          under: "MFC #43590",
          category: "Books",
          cells: ["Collection Item", "$51.88"],
        },
        {
          title: "Kasane Teto - Plushie",
          image: "/example-item3.webp",
          under: "MFC #1544982",
          category: "Plushes",
          cells: ["Item", "$29.33"],
        },
        {
          title: "Vocaloid - Hatsune Miku - 1/7 - Shaohua Ver.",
          image: "/example-item4.webp",
          under: "MFC #1491120",
          category: "Prepainted",
          cells: ["Item", "$189.99"],
        },
      ],
    },
  } satisfies Record<Destination, Page>;
}

const DESTINATIONS = [
  "order",
  "collection",
  "wishlist",
  "list",
] as const satisfies readonly Destination[];

/** The app, open on the page the sentence names. What the sentence adds arrives in that page. */
export function HeroWindow({
  destination,
  added,
}: {
  readonly destination: Destination;
  readonly added: boolean;
}) {
  const pages = useMemo(() => pagesAt(new Date()), []);
  return (
    <div role="img" aria-label="The myakiba app" className="hero-app">
      {DESTINATIONS.map((name) => (
        <div
          key={name}
          inert
          aria-hidden
          data-shown={name === destination ? "" : undefined}
          className="hero-app-page"
        >
          <AppShell path={pages[name].path}>
            <PageBody page={pages[name]} added={added && name === destination} />
          </AppShell>
        </div>
      ))}
    </div>
  );
}

function PageBody({ page, added }: { readonly page: Page; readonly added: boolean }) {
  const columns = page.columns.map((column) => column.width).join(" ");
  const kept = page.columns.flatMap((column) => (column.keeps ? [column.width] : [])).join(" ");
  return (
    <div
      className="flex flex-col gap-6"
      style={{ "--columns": columns, "--kept": kept } as CSSProperties}
    >
      <div className="flex min-h-9 items-center justify-between gap-4">
        <h2 className="page-title">
          {page.title}
          {page.meta === undefined ? null : (
            <span className="ml-3 text-base font-normal tracking-normal text-muted-foreground tabular-nums">
              {added ? page.meta.after : page.meta.before}
            </span>
          )}
        </h2>
        <span className={buttonVariants()}>
          <HugeiconsIcon icon={Add01Icon} data-icon="inline-start" strokeWidth={2} />
          Add
        </span>
      </div>
      {page.figures.length === 0 ? null : (
        <div className="hero-app-figures">
          {page.figures.map((figure) => (
            <div key={figure.title} className="flex min-w-0 flex-col gap-0.5">
              <p className="eyebrow">{figure.title}</p>
              <p className="display text-2xl leading-8 font-medium tabular-nums">
                <span
                  key={added && figure.before !== figure.after ? "after" : "before"}
                  className={cn(
                    "inline-block",
                    added && figure.before !== figure.after && "hero-app-counted",
                  )}
                >
                  {added ? figure.after : figure.before}
                </span>
              </p>
            </div>
          ))}
        </div>
      )}
      <div className="text-sm">
        <div className="hero-app-row h-8 border-b border-border/70 text-secondary-foreground/80">
          <span>{page.nameOfRows}</span>
          {page.columns.map((column) => (
            <span
              key={column.label}
              data-keeps={column.keeps ? "" : undefined}
              className={cn(column.numeric && "text-right")}
            >
              {column.label}
            </span>
          ))}
        </div>
        <div data-added={added ? "" : undefined} className="hero-app-arrivals">
          {page.arrivals.map((row, i) => (
            <div key={row.title} style={{ "--turn": i } as CSSProperties}>
              <div>
                <TableRow row={row} columns={page.columns} />
              </div>
            </div>
          ))}
        </div>
        {page.rows.map((row) => (
          <TableRow key={row.title} row={row} columns={page.columns} />
        ))}
      </div>
    </div>
  );
}

function TableRow({ row, columns }: { readonly row: Row; readonly columns: readonly Column[] }) {
  return (
    <div className="hero-app-row h-12">
      <span className={cn("flex min-w-0 items-center gap-3", row.nested && "pl-7")}>
        {row.opened ? (
          <HugeiconsIcon
            icon={ExpandIcon}
            className="-mr-1 size-4 shrink-0 rotate-90 text-muted-foreground"
          />
        ) : null}
        <Thumbnail image={row.image} />
        <span className="min-w-0">
          <span className="block truncate leading-5 font-medium">{row.title}</span>
          <span className="flex gap-2 overflow-hidden text-xs leading-4 whitespace-nowrap text-muted-foreground">
            {row.under}
            {row.category === undefined ? null : (
              <span style={{ color: CATEGORY_COLORS[row.category] }}>{row.category}</span>
            )}
          </span>
        </span>
      </span>
      {columns.map((column, i) => (
        <span
          key={column.label}
          data-keeps={column.keeps ? "" : undefined}
          className={cn("truncate tabular-nums", column.numeric && "text-right font-medium")}
        >
          {row.cells[i]}
        </span>
      ))}
    </div>
  );
}

function Thumbnail({ image }: { readonly image: string | null }) {
  if (image === null) {
    return (
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <HugeiconsIcon icon={PackageIcon} className="size-4" />
      </span>
    );
  }
  return <img src={image} alt="" className="size-9 shrink-0 rounded-md object-cover object-top" />;
}
