import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import type { IconSvgElement } from "@hugeicons/react";
import Add01Icon from "@hugeicons/core-free-icons/Add01Icon";
import Calendar01Icon from "@hugeicons/core-free-icons/Calendar01Icon";
import ChartColumnIcon from "@hugeicons/core-free-icons/ChartColumnIcon";
import CreditCardIcon from "@hugeicons/core-free-icons/CreditCardIcon";
import DatabaseIcon from "@hugeicons/core-free-icons/DatabaseIcon";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import Edit03Icon from "@hugeicons/core-free-icons/Edit03Icon";
import Folder01Icon from "@hugeicons/core-free-icons/Folder01Icon";
import FolderAddIcon from "@hugeicons/core-free-icons/FolderAddIcon";
import Home01Icon from "@hugeicons/core-free-icons/Home01Icon";
import LibraryIcon from "@hugeicons/core-free-icons/LibraryIcon";
import Loading03Icon from "@hugeicons/core-free-icons/Loading03Icon";
import PackageIcon from "@hugeicons/core-free-icons/PackageIcon";
import PanelLeftIcon from "@hugeicons/core-free-icons/PanelLeftIcon";
import SearchIcon from "@hugeicons/core-free-icons/Search01Icon";
import Settings01Icon from "@hugeicons/core-free-icons/Settings01Icon";
import StarIcon from "@hugeicons/core-free-icons/StarIcon";
import { Collapse, Stage, Window } from "@/components/stageshow/kit";
import type { Act } from "@/components/stageshow/kit";
import { BackIcon, NavigateIcon } from "@/lib/icons";
import type { DemoProps } from "../demo-props";
import { KURISU, MADOKA, MIKU_BIRTHDAY, MIKU_SHAOHUA, MIKU_V3, SAYA } from "../items";
import "./command-menu.css";

// From the dashboard, Cmd+K opens the command menu and "miku" is typed.
// Navigate narrows on every key and drops away, one row searches while the
// query settles, then "Miku preorders" lands under Orders and one item under
// Items. As in the app, the first result takes the highlight, so Enter opens
// the order's page. The pointer clicks Back, the cause of the reset. On the
// empty query the Actions group's "Add items" sits under Navigate, below the
// list's fold; no word of "miku" starts its title or keywords, so it drops on
// the first key and never shows with the results.
//
// Real strings: the placeholder, the query, the group headings, the Navigate
// rows the typing filters, the results, and the order page.

type View = "dashboard" | "order";

type S = {
  readonly open: boolean;
  readonly query: string;
  readonly searched: boolean;
  readonly view: View;
};

const initial: S = { open: false, query: "", searched: false, view: "dashboard" };
const poster: S = { open: true, query: "miku", searched: true, view: "dashboard" };

const cls = (name: string) => `mk-command-menu-${name}`;

interface NavItem {
  readonly title: string;
  readonly icon: IconSvgElement;
}

// The app's Navigate rows, in its order (APP_COMMAND_NAVIGATION_ITEMS).
const NAV: readonly NavItem[] = [
  { title: "Dashboard", icon: Home01Icon },
  { title: "Analytics", icon: ChartColumnIcon },
  { title: "Expenses", icon: CreditCardIcon },
  { title: "Orders", icon: PackageIcon },
  { title: "Collection", icon: LibraryIcon },
  { title: "Wishlist", icon: StarIcon },
  { title: "Lists", icon: Folder01Icon },
  { title: "Item Database", icon: DatabaseIcon },
  { title: "Calendar", icon: Calendar01Icon },
  { title: "Trash", icon: Delete02Icon },
  { title: "Settings", icon: Settings01Icon },
];

// The Actions group's one row (app-command.tsx): it stands under Navigate on
// the empty query and drops with the first key of "miku".
const ADD_ITEMS: NavItem = { title: "Add items", icon: Add01Icon };

const ORDER = {
  title: "Miku preorders",
  shop: "AmiAmi",
  shipping: "EMS",
  items: "3 items",
  images: [MIKU_V3.src, MIKU_SHAOHUA.src, MIKU_BIRTHDAY.src],
} as const;

const ITEM = MIKU_SHAOHUA;

/** The app's rule for the pages above the results: the title starts with the search. */
function matches(item: NavItem, query: string): boolean {
  return item.title.toLowerCase().startsWith(query.toLowerCase());
}

// Row geometry, as the app's command items lay out: a 32px lead with 8px
// above and below, a 28px group heading, 4px of group padding at each end
const ROW = 52;
const LOADING_ROW = 48;
const GROUP = 8 + 28;
const LIST_MAX = { wide: 281, compact: 233 } as const;

function listHeight(s: S, compact: boolean): number {
  const nav = NAV.filter((item) => matches(item, s.query)).length;
  const navigate = nav > 0 ? GROUP + nav * ROW : 0;
  const actions = matches(ADD_ITEMS, s.query) ? GROUP + ROW : 0;
  const results = 2 * GROUP + (compact ? 3 : 4) * ROW;
  const typed = s.searched ? results : LOADING_ROW;
  const search = s.query ? typed : 0;
  return navigate + actions + search;
}

/** Which row cmdk highlights: the first enabled row, once there is one. */
function selectedRow(s: S): string {
  const first = NAV.find((item) => matches(item, s.query));
  if (first) return `nav-${first.title}`;
  return "order";
}

async function script(a: Act<S>) {
  await a.wait(800);
  a.mark("open");
  await a.key("cmd+k");
  await a.set({ open: true });
  await a.wait(800);
  a.mark("type");
  await a.type("query", "miku", { interval: 100 });
  // The search waits out its 200ms debounce, then the results come back
  await a.wait(240);
  a.mark("results");
  await a.set({ searched: true });
  await a.wait(2200);
  a.mark("enter");
  await a.key("enter");
  await a.set({ open: false, view: "order" });
  await a.wait(500);
  // Closing clears the input, as the app does, out of sight
  await a.snap({ query: "", searched: false }, "dialog");
  await a.wait(2000);
  a.mark("back");
  await a.moveCursor({ at: "back", x: 0.14, y: 0.55 });
  await a.wait(150);
  await a.click({ at: "back", x: 0.14, y: 0.55 });
  await a.set({ view: "dashboard" });
  await a.wait(300);
  await a.moveCursor("rest", { duration: 600 });
  await a.wait(200);
}

function Icon({ icon, size = 16 }: { readonly icon: IconSvgElement; readonly size?: number }) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={1.5} />;
}

function AppHeader({ compact }: { readonly compact: boolean }) {
  return (
    <div className={cls("header")}>
      <span className={cls("header-button")}>
        <Icon icon={PanelLeftIcon} />
      </span>
      <span className={cls("header-button")}>
        <Icon icon={SearchIcon} />
      </span>
      {compact ? null : (
        <>
          <span className={cls("spacer")} />
          <span className={cls("add")}>
            <HugeiconsIcon icon={Add01Icon} size={16} strokeWidth={2} />
          </span>
          <span className={cls("avatar")} />
        </>
      )}
    </div>
  );
}

const DAYS = Array.from({ length: 21 }, (_, i) => i);
const RELEASES = new Map([
  [4, KURISU.src],
  [9, MADOKA.src],
  [16, SAYA.src],
]);
const CHART = [44, 62, 38, 70, 52, 86, 58, 48] as const;

const KPIS = [
  ["Total Items", "237"],
  ["Total Spent", "$22,728.27"],
  ["Active Orders", "28"],
  ["Unpaid Costs", "$2,556.70"],
] as const;
const BREAKDOWN = [
  ["Prepainted", "$17,204.80"],
  ["Plushes", "$2,310.42"],
  ["Books", "$1,846.55"],
  ["Accessories", "$1,366.50"],
] as const;

function Dashboard() {
  const month = new Date().toLocaleDateString("en-US", { month: "long" });
  return (
    <div className={cls("dashboard")}>
      <div className={cls("title-row")}>
        <span className={cls("title")}>Dashboard</span>
        <span className={cls("tabs")}>
          <span className={cls("tab")} data-active>
            Overview
          </span>
          <span className={cls("tab")}>Monthly</span>
        </span>
      </div>
      <div className={cls("kpis")}>
        {KPIS.map(([label, value]) => (
          <span key={label} className={cls("kpi")}>
            <span className={cls("line-label")}>{label}</span>
            <span className={cls("kpi-value")}>{value}</span>
          </span>
        ))}
      </div>
      <div className={cls("panels")}>
        <section className={cls("panel")}>
          <span className={cls("panel-title")}>237 items across 4 categories</span>
          {BREAKDOWN.map(([label, value]) => (
            <span key={label} className={cls("line")}>
              <span className={cls("line-label")}>{label}</span>
              <span>{value}</span>
            </span>
          ))}
        </section>
        <section className={cls("panel")}>
          <span className={cls("panel-title")}>3 orders releasing in {month}</span>
          <span className={cls("chart")}>
            {CHART.map((h, i) => (
              <span key={`${h}-${String(i)}`} className={cls("column")} style={{ height: h }} />
            ))}
          </span>
        </section>
        <section className={cls("panel")}>
          <span className={cls("panel-title")}>{month}</span>
          <span className={cls("calendar")}>
            {DAYS.map((day) => {
              const image = RELEASES.get(day);
              return (
                <span key={day} className={cls("day")}>
                  {image ? <img src={image} alt="" draggable={false} /> : null}
                </span>
              );
            })}
          </span>
        </section>
      </div>
    </div>
  );
}

function Thumbs({
  images,
  className,
}: {
  readonly images: readonly string[];
  readonly className: string;
}) {
  return (
    <span className={className} data-count={images.length}>
      {images.map((src) => (
        <img key={src} src={src} alt="" draggable={false} />
      ))}
    </span>
  );
}

const COSTS = [
  ["Items", "$692.99"],
  ["Shipping", "$38.50"],
  ["Total", "$731.49"],
] as const;

const STEPS = [
  { title: "Ordered", state: "current" },
  { title: "Shipped", state: "todo" },
  { title: "Owned", state: "todo" },
] as const;

function OrderPage({ compact }: { readonly compact: boolean }) {
  return (
    <div className={cls("order-page")}>
      <span className={cls("back")} data-target="back">
        <HugeiconsIcon icon={BackIcon} size={14} strokeWidth={1.5} />
        <span>Back</span>
      </span>
      <div className={cls("hero")}>
        <Thumbs images={ORDER.images} className={cls("hero-thumbs")} />
        <div className={cls("hero-text")}>
          <div className={cls("hero-title-row")}>
            <span className={cls("hero-title")}>{ORDER.title}</span>
            <span className={cls("status")}>
              <span className={cls("dot")} />
              Ordered
              <span className={cls("badge")}>Paid</span>
            </span>
          </div>
          <div className={cls("meta")}>
            <span>{ORDER.shop}</span>
            <span>{ORDER.shipping}</span>
            <span>{ORDER.items}</span>
          </div>
        </div>
        {compact ? null : (
          <div className={cls("actions")}>
            <span className={cls("button")}>
              <Icon icon={FolderAddIcon} />
              Add to List
            </span>
            <span className={cls("button")}>
              <Icon icon={Edit03Icon} />
              Edit
            </span>
            <span className={`${cls("button")} ${cls("button-icon")}`}>
              <Icon icon={Delete02Icon} />
            </span>
          </div>
        )}
      </div>
      <div className={cls("summary")}>
        <section className={cls("section")}>
          <span className={cls("section-title")}>Progress</span>
          <span className={cls("timeline")}>
            {STEPS.map((step) => (
              <span key={step.title} className={cls("step")} data-state={step.state}>
                <span className={cls("step-mark")} />
                {step.title}
              </span>
            ))}
          </span>
        </section>
        {compact ? null : (
          <section className={`${cls("section")} ${cls("costs")}`}>
            <span className={cls("section-title")}>Cost breakdown</span>
            {COSTS.map(([label, value]) => (
              <span key={label} className={cls("line")}>
                <span className={cls("line-label")}>{label}</span>
                <span>{value}</span>
              </span>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}

function CommandRow({
  value,
  selected,
  lead,
  title,
  subtitle,
}: {
  readonly value: string;
  readonly selected: string;
  readonly lead: ReactNode;
  readonly title: ReactNode;
  readonly subtitle?: ReactNode;
}) {
  return (
    <div className={cls("item")} data-selected={value === selected || undefined}>
      {lead}
      <span className={cls("item-text")}>
        <span className={cls("item-title")}>{title}</span>
        {subtitle ? <span className={cls("item-subtitle")}>{subtitle}</span> : null}
      </span>
    </div>
  );
}

function LeadIcon({ icon }: { readonly icon: IconSvgElement }) {
  return (
    <span className={cls("lead")}>
      <Icon icon={icon} />
    </span>
  );
}

function LoadingRow({ label }: { readonly label: string }) {
  return (
    <div className={`${cls("item")} ${cls("loading")}`}>
      <span className={`${cls("lead")} ${cls("lead-muted")}`}>
        <span className={cls("spinner")}>
          <Icon icon={Loading03Icon} />
        </span>
      </span>
      <span className={cls("loading-label")}>{label}</span>
    </div>
  );
}

function SearchGroup({
  heading,
  children,
}: {
  readonly heading: string;
  readonly children: ReactNode;
}) {
  return (
    <div className={cls("group")}>
      <div className={cls("heading")}>{heading}</div>
      {children}
    </div>
  );
}

function CommandDialog({ s, compact }: { readonly s: S; readonly compact: boolean }) {
  const selected = selectedRow(s);
  const navOpen = NAV.some((item) => matches(item, s.query));
  const overflow = listHeight(s, compact) > (compact ? LIST_MAX.compact : LIST_MAX.wide);
  const quoted = `“${s.query}”`;
  return (
    <div className={cls("dialog")} data-show={s.open || undefined} data-target="dialog">
      <div className={cls("input")}>
        <span className={cls("search-icon")}>
          <HugeiconsIcon icon={SearchIcon} size={18} strokeWidth={2} />
        </span>
        <span className={cls("field")}>
          {s.query ? (
            <span className={cls("query")} data-typing>
              {s.query}
            </span>
          ) : null}
          <span key={s.query} className={cls("caret")} />
          <span
            className={cls("placeholder")}
            data-hidden={s.query.length > 0 || undefined}
            data-typing
          >
            Search items, orders, characters, shops, or pages…
          </span>
        </span>
      </div>
      <div className={cls("list")} data-overflow={overflow || undefined}>
        <Collapse className={cls("collapse")} open={navOpen}>
          <div className={cls("group")}>
            <div className={cls("heading")}>Navigate</div>
            {NAV.map((item) => (
              <Collapse key={item.title} className={cls("collapse")} open={matches(item, s.query)}>
                <CommandRow
                  value={`nav-${item.title}`}
                  selected={selected}
                  lead={<LeadIcon icon={item.icon} />}
                  title={item.title}
                  subtitle={`Open ${item.title}`}
                />
              </Collapse>
            ))}
          </div>
        </Collapse>
        <Collapse className={cls("collapse")} open={matches(ADD_ITEMS, s.query)}>
          <div className={cls("group")}>
            <div className={cls("heading")}>Actions</div>
            <CommandRow
              value="add-items"
              selected={selected}
              lead={<LeadIcon icon={ADD_ITEMS.icon} />}
              title={ADD_ITEMS.title}
              subtitle="Open the Add page to review your picks or search myakiba"
            />
          </div>
        </Collapse>
        {/* Solid: it opens below the fold on the first key, so its rows are
            already drawn when Navigate drops away and they rise into view */}
        <Collapse className={cls("collapse")} open={s.query.length > 0} solid>
          <div className={cls("slot")} data-searched={s.searched || undefined}>
            <div className={cls("slot-loading")}>
              <LoadingRow label="Searching…" />
            </div>
            <div className={cls("slot-result")}>
              <SearchGroup heading="Orders">
                <CommandRow
                  value="order"
                  selected={selected}
                  lead={<Thumbs images={ORDER.images} className={cls("thumbs")} />}
                  title={ORDER.title}
                  subtitle={
                    <span className={cls("row-facts")}>
                      {ORDER.shop}
                      <span className={cls("badge")} data-status="ordered">
                        Ordered
                      </span>
                      <span className={cls("badge")}>Paid</span>
                    </span>
                  }
                />
                <CommandRow
                  value="orders-all"
                  selected={selected}
                  lead={<LeadIcon icon={NavigateIcon} />}
                  title={<span data-typing>{`View all orders for ${quoted}`}</span>}
                />
              </SearchGroup>
              <SearchGroup heading="Items">
                <CommandRow
                  value="item"
                  selected={selected}
                  lead={<img className={cls("thumb")} src={ITEM.src} alt="" draggable={false} />}
                  title={ITEM.title}
                  subtitle={
                    <span className={cls("row-facts")}>
                      {ITEM.category}
                      <span className={cls("badge")} data-status="held">
                        On order
                      </span>
                    </span>
                  }
                />
                {/* The phone column's list ends at the item; this row sits below its fold */}
                {compact ? null : (
                  <CommandRow
                    value="items-all"
                    selected={selected}
                    lead={<LeadIcon icon={NavigateIcon} />}
                    title={<span data-typing>{`View all items for ${quoted}`}</span>}
                  />
                )}
              </SearchGroup>
            </div>
          </div>
        </Collapse>
      </div>
    </div>
  );
}

export function CommandMenuDemo({ theme }: DemoProps) {
  return (
    <Stage<S>
      width={960}
      height={440}
      compact={{ below: 560, width: 358, height: 400 }}
      initial={initial}
      poster={poster}
      script={script}
      play="loop"
      theme={theme}
      keys="top"
      cursor={{ at: "rest" }}
      className="look-myakiba mk-command-menu"
    >
      {(s, _rect, layout) => {
        const compact = layout === "compact";
        return (
          <>
            <Window className={cls("window")}>
              {/* The page runs on past the window's foot, as a scrolled app does */}
              <div className={cls("app")} data-crop>
                <AppHeader compact={compact} />
                <div className={cls("pages")}>
                  <div className={cls("page")} data-show={s.view === "dashboard" || undefined}>
                    <Dashboard />
                  </div>
                  <div className={cls("page")} data-show={s.view === "order" || undefined}>
                    <OrderPage compact={compact} />
                  </div>
                </div>
                <div className={cls("scrim")} data-show={s.open || undefined} />
                <CommandDialog s={s} compact={compact} />
              </div>
            </Window>
            <span className={cls("rest")} data-target="rest" aria-hidden />
          </>
        );
      }}
    </Stage>
  );
}
