import type { ReactNode } from "react";
import { PlusIcon } from "@/components/icons/plus-icon";
import { TrashIcon } from "@/components/icons/trash-icon";
import { PencilIcon } from "@/components/icons/pencil-icon";
import { FolderPlusIcon } from "@/components/icons/folder-plus-icon";
import { Loader3Icon } from "@/components/icons/loader-3-icon";
import { SidebarIcon } from "@/components/icons/sidebar-icon";
import { SearchIcon } from "@/components/icons/search-icon";
import { StatusIcon } from "@/components/order-status";
import { Collapse, Stage, Window } from "@/components/stageshow/kit";
import type { Act } from "@/components/stageshow/kit";
import { APP_COMMAND_NAVIGATION_ITEMS } from "@/lib/app-navigation";
import type { AppNavigationItem } from "@/lib/app-navigation";
import { getCategoryColor } from "@/lib/category-colors";
import { BackIcon, NavigateIcon } from "@/lib/icons";
import type { IconComponent } from "@/lib/icons";
import { Thumbs } from "../app-parts";
import type { DemoProps } from "../demo-props";
import { KURISU, MADOKA, MIKU_BIRTHDAY, MIKU_SHAOHUA, MIKU_V3, SAYA } from "../items";
import "./command-menu.css";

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

type NavItem = Pick<AppNavigationItem, "title" | "icon">;

const PAGES: readonly NavItem[] = [
  ...APP_COMMAND_NAVIGATION_ITEMS,
  { title: "Add items", icon: PlusIcon },
];

const ORDER = {
  title: "Miku preorders",
  shop: "AmiAmi",
  shipping: "EMS",
  items: "3 items",
  images: [MIKU_V3.src, MIKU_SHAOHUA.src, MIKU_BIRTHDAY.src],
} as const;

const ITEM = MIKU_SHAOHUA;

async function script(a: Act<S>) {
  await a.wait(800);
  a.mark("open");
  await a.key("cmd+k");
  await a.set({ open: true });
  await a.wait(800);
  a.mark("type");
  await a.type("query", "miku", { interval: 100 });
  await a.wait(240);
  a.mark("results");
  await a.set({ searched: true });
  await a.wait(2200);
  a.mark("enter");
  await a.key("enter");
  await a.set({ open: false, view: "order" });
  await a.wait(500);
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

function Icon({
  icon: Glyph,
  size = 16,
}: {
  readonly icon: IconComponent;
  readonly size?: number;
}) {
  return <Glyph width={size} height={size} />;
}

function AppHeader({ compact }: { readonly compact: boolean }) {
  return (
    <div className={cls("header")}>
      <span className={cls("header-button")}>
        <Icon icon={SidebarIcon} />
      </span>
      <span className={cls("header-button")}>
        <Icon icon={SearchIcon} />
      </span>
      {compact ? null : (
        <>
          <span className={cls("spacer")} />
          <span className={cls("add")}>
            <PlusIcon width={16} height={16} />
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
        <BackIcon width={14} height={14} />
        <span>Back</span>
      </span>
      <div className={cls("hero")}>
        <Thumbs images={ORDER.images} className={cls("hero-thumbs")} />
        <div className={cls("hero-text")}>
          <div className={cls("hero-title-row")}>
            <span className={cls("hero-title")}>{ORDER.title}</span>
            <span className={cls("status")}>
              <StatusIcon status="Ordered" />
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
              <Icon icon={FolderPlusIcon} />
              Add to List
            </span>
            <span className={cls("button")}>
              <Icon icon={PencilIcon} />
              Edit
            </span>
            <span className={`${cls("button")} ${cls("button-icon")}`}>
              <Icon icon={TrashIcon} />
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
  selected = false,
  lead,
  title,
  detail,
}: {
  readonly selected?: boolean;
  readonly lead: ReactNode;
  readonly title: string;
  readonly detail?: ReactNode;
}) {
  return (
    <div className={cls("item")} data-selected={selected || undefined}>
      {lead}
      <span className={cls("item-text")}>
        <span className={cls("item-title")}>{title}</span>
        {detail ? <span className={cls("item-detail")}>{detail}</span> : null}
      </span>
    </div>
  );
}

function ViewAllRow({ title }: { readonly title: string }) {
  return (
    <CommandRow
      lead={
        <span className={`${cls("lead")} ${cls("lead-wide")}`}>
          <Icon icon={NavigateIcon} />
        </span>
      }
      title={title}
    />
  );
}

function LoadingRow({ label }: { readonly label: string }) {
  return (
    <div className={`${cls("item")} ${cls("loading")}`}>
      <span className={cls("spinner")}>
        <Icon icon={Loader3Icon} />
      </span>
      {label}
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
  const browsing = s.query === "";
  return (
    <div
      className={`${cls("dialog")} mk-steady-text`}
      data-show={s.open || undefined}
      data-target="dialog"
    >
      <div className={cls("input")}>
        {browsing ? null : (
          <span className={cls("query")} data-typing>
            {s.query}
          </span>
        )}
        <span key={s.query} className={cls("caret")} />
        <span className={cls("placeholder")} data-hidden={!browsing || undefined} data-typing>
          Search…
        </span>
      </div>
      <div className={cls("list")} data-overflow={browsing || undefined}>
        <Collapse className={cls("collapse")} open={browsing}>
          {PAGES.map(({ title, icon }, index) => (
            <CommandRow
              key={title}
              selected={browsing && index === 0}
              lead={
                <span className={cls("lead")}>
                  <Icon icon={icon} />
                </span>
              }
              title={title}
            />
          ))}
        </Collapse>
        <Collapse className={cls("collapse")} open={!browsing} solid>
          <div className={cls("slot")} data-searched={s.searched || undefined}>
            <div className={cls("slot-loading")}>
              <LoadingRow label="Searching…" />
            </div>
            <div className={cls("slot-result")}>
              <SearchGroup heading="Orders">
                <CommandRow
                  selected
                  lead={<Thumbs images={ORDER.images} className={cls("thumbs")} />}
                  title={ORDER.title}
                  detail={
                    <>
                      {ORDER.shop}
                      <span className={cls("item-status")}>
                        <StatusIcon status="Ordered" />
                        Ordered
                      </span>
                      <span className={cls("badge")}>Paid</span>
                    </>
                  }
                />
                <ViewAllRow title="View all orders" />
              </SearchGroup>
              <SearchGroup heading="Items">
                <CommandRow
                  lead={<img className={cls("thumb")} src={ITEM.src} alt="" draggable={false} />}
                  title={ITEM.title}
                  detail={
                    <span style={{ color: getCategoryColor(ITEM.category) }}>{ITEM.category}</span>
                  }
                />
                {compact ? null : <ViewAllRow title="View all items" />}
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
              <div className={cls("app")} data-crop>
                <AppHeader compact={compact} />
                <div className={cls("pages")}>
                  <div
                    className={`${cls("page")} mk-steady-text`}
                    data-show={s.view === "dashboard" || undefined}
                  >
                    <Dashboard />
                  </div>
                  <div
                    className={`${cls("page")} mk-steady-text`}
                    data-show={s.view === "order" || undefined}
                  >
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
