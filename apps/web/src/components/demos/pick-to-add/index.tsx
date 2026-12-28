import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import type { IconSvgElement } from "@hugeicons/react";
import Add01Icon from "@hugeicons/core-free-icons/Add01Icon";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import DatabaseIcon from "@hugeicons/core-free-icons/DatabaseIcon";
import FilterIcon from "@hugeicons/core-free-icons/FilterIcon";
import Folder01Icon from "@hugeicons/core-free-icons/Folder01Icon";
import GridViewIcon from "@hugeicons/core-free-icons/GridViewIcon";
import Image01Icon from "@hugeicons/core-free-icons/Image01Icon";
import LeftToRightListDashIcon from "@hugeicons/core-free-icons/LeftToRightListDashIcon";
import LibraryIcon from "@hugeicons/core-free-icons/LibraryIcon";
import Loading03Icon from "@hugeicons/core-free-icons/Loading03Icon";
import Menu01Icon from "@hugeicons/core-free-icons/Menu01Icon";
import PackageAddIcon from "@hugeicons/core-free-icons/PackageAddIcon";
import PackageIcon from "@hugeicons/core-free-icons/PackageIcon";
import PanelLeftIcon from "@hugeicons/core-free-icons/PanelLeftIcon";
import SearchIcon from "@hugeicons/core-free-icons/Search01Icon";
import StarIcon from "@hugeicons/core-free-icons/StarIcon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import { Bar, Popover, Roll, Stage, Window } from "@/components/stageshow/kit";
import type { Act, Layout, Point, Rect } from "@/components/stageshow/kit";
import { DisclosureIcon, ExpandIcon, ExternalIcon } from "@/lib/icons";
import type { DemoProps } from "../demo-props";
import { MADOKA, MIKU_SHAOHUA, MIKU_V3, TETO, priceOf } from "../items";
import "./pick-to-add.css";

type Page = "mfc" | "add" | "collection";
type Pick = "idle" | "busy" | "picked";
type Row = "saving" | "item";
type Commit = "idle" | "loading" | "success";

type S = {
  readonly page: Page;
  readonly pick: Pick;
  readonly note: boolean;
  readonly row: Row;
  readonly menu: boolean;
  readonly collection: boolean;
  readonly commit: Commit;
  readonly committed: boolean;
  readonly toast: boolean;
};

const initial: S = {
  page: "mfc",
  pick: "idle",
  note: false,
  row: "saving",
  menu: false,
  collection: false,
  commit: "idle",
  committed: false,
  toast: false,
};

const poster: S = {
  ...initial,
  page: "collection",
  pick: "picked",
  note: true,
  row: "item",
  committed: true,
};

const cls = (name: string) => `mk-pick-to-add-${name}`;

const FIGURE = MIKU_SHAOHUA.src;
const TITLE = "Vocaloid - Hatsune Miku - 1/7 - Shaohua (Myethos)";
const MFC_ID = "998271";
const MFC_URL = `myfigurecollection.net/item/${MFC_ID}`;
const ADD_URL = "myakiba.app/add?from=mfc";
const COLLECTION_URL =
  "myakiba.app/collection?ids=%5B%227f3c2a9e-41d8-4b6e-9c1a-2d5e8f0b6a13%22%5D";
const URLS = { mfc: MFC_URL, add: ADD_URL, collection: COLLECTION_URL } satisfies Record<
  Page,
  string
>;

const REST = { wide: { x: 812, y: 300 }, compact: { x: 250, y: 214 } };
const SETTLE = {
  wide: { at: "new-row", x: 0.5, y: 0.5 },
  compact: { at: "new-row", x: 0.93, y: 0.76 },
};

async function script(a: Act<S>): Promise<void> {
  await a.wait(600);
  a.mark("pick");
  await a.click({ at: "pick", x: 0.8, y: 0.78 });
  await a.set({ pick: "busy" });
  await a.wait(750);
  a.mark("picked");
  await a.set({ pick: "picked", note: true });
  await a.wait(1100);
  a.mark("review");
  await a.click({ at: "review", x: 0.55, y: 0.75 });
  await a.set({ page: "add" });
  await a.wait(250);
  await a.moveCursor({ at: "choose", x: 1.6, y: -0.4 }, { duration: 650 });
  a.mark("saved");
  await a.set({ row: "item" });
  await a.wait(700);
  a.mark("choose");
  await a.click({ at: "choose", x: 0.9, y: 0.7 });
  await a.set({ menu: true });
  await a.wait(350);
  await a.moveCursor({ at: "collection", x: 0.82, y: 0.55 });
  await a.wait(180);
  await a.click();
  await a.set({ menu: false, collection: true });
  await a.wait(800);
  a.mark("commit");
  await a.click({ at: "commit", x: 0.9, y: 0.78 });
  await a.set({ commit: "loading" });
  await a.wait(700);
  a.mark("committed");
  await a.set({ commit: "success", committed: true, collection: false, toast: true });
  await a.wait(900);
  await a.set({ commit: "idle" });
  await a.wait(500);
  a.mark("view");
  await a.click({ at: "view", x: 0.82, y: 0.78 });
  await a.set({ toast: false });
  await a.wait(160);
  await a.set({ page: "collection" });
  await a.wait(500);
  await a.moveCursor(SETTLE[a.layout], { duration: 700 });
  a.mark("hold");
  await a.wait(2400);
}

function Icon({
  icon,
  size = 16,
  stroke = 1.5,
}: {
  readonly icon: IconSvgElement;
  readonly size?: number;
  readonly stroke?: number;
}) {
  return <HugeiconsIcon icon={icon} size={size} strokeWidth={stroke} />;
}

const SITE_NAV = ["Databases", "Pictures", "Community"] as const;
const NEIGHBORS = ["¥ Buy", "Add to my collection"] as const;
const SPECS = [
  ["Category", "Prepainted"],
  ["Character", "Hatsune Miku"],
  ["Company", "Myethos"],
  ["Artist", "ASK"],
  ["Releases", "2021 as Standard (Japan)"],
] as const;

function PickToggle({ pick }: { readonly pick: Pick }) {
  return (
    <span
      className={cls("toggle")}
      data-target="pick"
      data-state={pick}
      aria-pressed={pick === "picked"}
    >
      <span className={cls("toggle-label")} data-on={pick === "idle" || undefined}>
        Pick for myakiba
      </span>
      <span className={cls("toggle-label")} data-on={pick === "busy" || undefined}>
        Working…
      </span>
      <span className={cls("toggle-label")} data-on={pick === "picked" || undefined}>
        ✓ Picked
      </span>
    </span>
  );
}

function CatalogPage({ s, compact }: { readonly s: S; readonly compact: boolean }) {
  return (
    <div className={cls("page")} data-show={s.page === "mfc" || undefined}>
      <div className={cls("site-head")}>
        <span className={cls("site-name")}>MyFigureCollection</span>
        {compact ? null : (
          <span className={cls("site-nav")}>
            {SITE_NAV.map((name) => (
              <span key={name}>{name}</span>
            ))}
          </span>
        )}
        <span className={cls("site-search")}>Search</span>
      </div>
      <div className={cls("item")}>
        <span className={cls("item-image")}>
          <img src={FIGURE} alt="" draggable={false} />
        </span>
        <div className={cls("item-main")}>
          <span className={cls("crumbs")}>
            {compact ? null : "Databases › "}Item #{MFC_ID}
          </span>
          <span className={cls("item-title")}>{TITLE}</span>
          {compact ? null : <Actions s={s} compact={false} />}
          <span className={cls("specs")}>
            {SPECS.slice(0, compact ? 4 : 5).map(([label, value]) => (
              <span key={label} className={cls("spec")}>
                <span className={cls("spec-label")}>{label}</span>
                {value}
              </span>
            ))}
          </span>
        </div>
        {compact ? null : <Related />}
      </div>
      {compact ? <Actions s={s} compact /> : null}
      <p className={cls("note")} data-show={s.note || undefined} role="status">
        1 picked ·{" "}
        <span className={cls("note-link")} data-target="review" data-cursor="hand">
          Review in myakiba
        </span>
      </p>
    </div>
  );
}

const RELATED = [MADOKA, MIKU_V3, TETO] as const;

function Related() {
  return (
    <div className={cls("related")}>
      <span className={cls("related-head")}>Related Items</span>
      {RELATED.map((r) => (
        <span key={r.src} className={cls("related-row")}>
          <span className={cls("related-thumb")}>
            <img src={r.src} alt="" draggable={false} />
          </span>
          <span className={cls("related-text")}>
            <span>{r.title}</span>
            <span className={cls("spec-label")}>{r.category}</span>
          </span>
        </span>
      ))}
    </div>
  );
}

function Actions({ s, compact }: { readonly s: S; readonly compact: boolean }) {
  return (
    <span className={cls("actions")}>
      {NEIGHBORS.slice(0, compact ? 1 : 2).map((label) => (
        <span key={label} className={cls("action")}>
          {label}
        </span>
      ))}
      <PickToggle pick={s.pick} />
    </span>
  );
}

function AppHeader() {
  return (
    <div className={cls("app-head")}>
      <span className={cls("head-group")}>
        <span className={cls("iconbtn")}>
          <Icon icon={PanelLeftIcon} />
        </span>
        <span className={cls("iconbtn")} data-wide>
          <Icon icon={SearchIcon} />
        </span>
      </span>
      <span className={cls("head-group")}>
        <span className={cls("plus")}>
          <Icon icon={Add01Icon} stroke={2} />
        </span>
        <Bar w={32} h={32} r={16} tone={2} />
      </span>
    </div>
  );
}

function Check({ on, dim }: { readonly on: boolean; readonly dim?: boolean }) {
  return (
    <span className={cls("check")} data-on={on || undefined} data-dim={dim || undefined}>
      <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2} />
    </span>
  );
}

type Choice = { readonly label: string; readonly icon: IconSvgElement; readonly target?: string };

const CHOICES: readonly (Choice | "sep")[] = [
  { label: "Collection", icon: LibraryIcon, target: "collection" },
  "sep",
  { label: "New Order", icon: PackageAddIcon },
  { label: "Existing Order", icon: PackageIcon },
  "sep",
  { label: "Item Database", icon: DatabaseIcon },
];

function ChoiceMenu({ s, at }: { readonly s: S; readonly at: Point }) {
  return (
    <Popover
      show={s.menu}
      origin="top left"
      className={cls("menu")}
      style={{ left: at.x, top: at.y }}
    >
      {CHOICES.map((choice, i) =>
        choice === "sep" ? (
          <span key={`sep-${i}`} className={cls("menu-sep")} />
        ) : (
          <span key={choice.label} className={cls("menu-item")} data-target={choice.target}>
            <Icon icon={choice.icon} />
            {choice.label}
          </span>
        ),
      )}
    </Popover>
  );
}

function commitLabel(s: S): string {
  if (s.committed) return "Select items to add";
  return s.collection ? "Add 1 to collection" : "Choose where these go";
}

function CommitButton({ s, compact }: { readonly s: S; readonly compact: boolean }) {
  const busy = s.commit !== "idle";
  const blocked = s.committed || !s.collection;
  return (
    <span
      className={cls("commit")}
      data-target="commit"
      data-blocked={(blocked && !busy) || undefined}
      data-busy={busy || undefined}
    >
      <span className={cls("commit-label")}>
        <Roll variant="fade">{compact ? "Add" : commitLabel(s)}</Roll>
      </span>
      <span className={cls("commit-icon")} data-on={s.commit === "loading" || undefined}>
        <span className={cls("spin")}>
          <Icon icon={Loading03Icon} />
        </span>
      </span>
      <span className={cls("commit-icon")} data-on={s.commit === "success" || undefined}>
        <Icon icon={Tick02Icon} stroke={2} />
      </span>
    </span>
  );
}

function Sentence({ s, compact }: { readonly s: S; readonly compact: boolean }) {
  const disabled = s.committed;
  const chosen = s.collection;
  return (
    <section
      className={cls("sentence")}
      aria-label="Destination"
      data-disabled={disabled || undefined}
    >
      {compact ? null : (
        <span className={cls("lead")}>
          <Swap texts={["Add 1 item to", "Add items to"]} on={disabled ? 1 : 0} />
        </span>
      )}
      <span
        className={cls("choose")}
        data-target="choose"
        data-cue={(!chosen && !disabled) || undefined}
        data-open={s.menu || undefined}
      >
        {compact ? null : (
          <span className={cls("choose-icon")} data-on={chosen || undefined}>
            <Icon icon={LibraryIcon} />
          </span>
        )}
        <span className={cls("choose-label")}>
          <Roll variant="fade">{chosen ? "Collection" : "choose where"}</Roll>
        </span>
        <span className={cls("chevron")}>
          <Icon icon={DisclosureIcon} stroke={2} />
        </span>
      </span>
      {compact ? (
        <span className={cls("folded")}>
          <Icon icon={StarIcon} stroke={2} />
          <Icon icon={Folder01Icon} stroke={2} />
        </span>
      ) : (
        <>
          <span className={cls("quiet")}>also on</span>
          <span className={cls("wishlist")}>
            <Check on={false} />
            <span className={cls("star")}>
              <Icon icon={StarIcon} stroke={2} />
            </span>
            Wishlist
          </span>
          <span className={cls("quiet")}>and</span>
          <span className={cls("lists")}>
            Lists
            <span className={cls("chevron")}>
              <Icon icon={DisclosureIcon} stroke={2} />
            </span>
          </span>
        </>
      )}
      <CommitButton s={s} compact={compact} />
    </section>
  );
}

function ItemRow({ s, compact }: { readonly s: S; readonly compact: boolean }) {
  const saved = s.row === "item";
  return (
    <div className={cls("row")} data-saved={saved || undefined}>
      <span className={cls("cell-check")}>
        <span className={cls("skeleton-check")} data-on={!saved || undefined} />
        <Check on={saved} />
      </span>
      <span className={cls("cell-item")}>
        <span className={cls("thumb")}>
          <span className={cls("thumb-spin")} data-on={!saved || undefined}>
            <span className={cls("spin")}>
              <Icon icon={Loading03Icon} />
            </span>
          </span>
          <img src={FIGURE} alt="" draggable={false} data-on={saved || undefined} />
        </span>
        <span className={cls("item-text")}>
          <span className={cls("row-title")}>{TITLE}</span>
          <span className={cls("row-sub")}>
            <Swap texts={["Saving…", `MFC #${MFC_ID}`]} on={saved ? 1 : 0} />
          </span>
        </span>
      </span>
      {compact ? null : (
        <>
          <span className={cls("cell")} data-on={saved || undefined}>
            {priceOf(MIKU_SHAOHUA)}
          </span>
          <span className={cls("cell")} data-on={saved || undefined}>
            1
          </span>
          <span className={cls("cell")} data-on={saved || undefined}>
            New
          </span>
        </>
      )}
      <span className={cls("row-actions")} data-on={saved || undefined}>
        <span className={cls("details")} data-enabled={s.collection || undefined}>
          <Icon icon={ExpandIcon} size={16} stroke={1.5} />
          Details
        </span>
        <span className={cls("remove")}>
          <Icon icon={Cancel01Icon} />
        </span>
      </span>
    </div>
  );
}

function Empty() {
  return (
    <div className={cls("empty")}>
      <span className={cls("empty-title")}>No items yet</span>
      <span className={cls("empty-body")}>
        Click Pick for myakiba on any MyFigureCollection item and it lands here.
      </span>
    </div>
  );
}

function Table({ s, compact }: { readonly s: S; readonly compact: boolean }) {
  return (
    <div className={cls("table")}>
      <div className={cls("thead")}>
        <span className={cls("cell-check")}>
          <Check on={!s.committed && s.row === "item"} dim={s.committed} />
        </span>
        <span className={cls("th")}>Item</span>
        {compact ? null : (
          <>
            <span className={cls("th")}>Price</span>
            <span className={cls("th")}>Count</span>
            <span className={cls("th")}>Condition</span>
          </>
        )}
      </div>
      <div className={cls("body")} data-empty={s.committed || undefined}>
        <div className={cls("body-row")}>
          <ItemRow s={s} compact={compact} />
        </div>
        <div className={cls("body-empty")}>
          <Empty />
        </div>
      </div>
      <div className={cls("foot")}>
        <span className={cls("foot-mfc")}>
          <Icon icon={SearchIcon} size={14} stroke={2} />
          {compact ? "MyFigureCollection" : "Search MyFigureCollection"}
          <Icon icon={ExternalIcon} size={14} stroke={2} />
        </span>
        <span className={cls("foot-search")}>{compact ? "myakiba" : "Search myakiba"}</span>
      </div>
    </div>
  );
}

function Toast({ s }: { readonly s: S }) {
  return (
    <div
      className={cls("toast")}
      data-target="toast"
      data-show={s.toast || undefined}
      role="status"
    >
      <span className={cls("toast-media")}>
        <img src={FIGURE} alt="" draggable={false} />
      </span>
      <span className={cls("toast-title")}>Added 1 to your collection</span>
      <span className={cls("toast-view")} data-target="view">
        View
      </span>
      <span className={cls("toast-close")}>
        <Icon icon={Cancel01Icon} stroke={2} />
      </span>
    </div>
  );
}

function AddPage({
  s,
  compact,
  menuAt,
}: {
  readonly s: S;
  readonly compact: boolean;
  readonly menuAt: Point;
}) {
  return (
    <div className={cls("page")} data-show={s.page === "add" || undefined}>
      <div className={cls("add")} data-target="add-content">
        <div className={cls("page-head")}>
          <span className={cls("page-title")}>Review your picks</span>
          <span className={cls("page-meta")}>
            <Swap texts={["1 Item", "0 Items"]} on={s.committed ? 1 : 0} />
          </span>
        </div>
        <Sentence s={s} compact={compact} />
        <Table s={s} compact={compact} />
        <ChoiceMenu s={s} at={menuAt} />
      </div>
    </div>
  );
}

function Swap({ texts, on }: { readonly texts: readonly string[]; readonly on: number }) {
  return (
    <span className={cls("swap")}>
      {texts.map((text, i) => (
        <span key={text} className={cls("swap-item")} data-on={i === on || undefined}>
          {text}
        </span>
      ))}
    </span>
  );
}

const COLLECTION_HEAD = ["Item", "Scale", "Count", "Price"] as const;

function CollectionPage({ s, compact }: { readonly s: S; readonly compact: boolean }) {
  return (
    <div className={cls("page")} data-show={s.page === "collection" || undefined}>
      <div className={cls("add")}>
        <div className={cls("page-head")}>
          <span className={cls("page-title")}>Collection</span>
        </div>
        <div className={cls("toolbar")}>
          <span className={cls("tool")} data-field>
            <Icon icon={SearchIcon} />
            Search
          </span>
          <span className={cls("tool")}>
            <Icon icon={FilterIcon} />
            {compact ? null : <span className={cls("tool-name")}>Filters</span>}
          </span>
          {compact ? null : (
            <span className={cls("views")}>
              {[LeftToRightListDashIcon, Menu01Icon, GridViewIcon, Image01Icon].map((icon, i) => (
                <span key={i} className={cls("view")} data-on={i === 0 || undefined}>
                  <Icon icon={icon} />
                </span>
              ))}
            </span>
          )}
          <span className={cls("toolbar-add")}>
            <Icon icon={Add01Icon} stroke={2} />
            {compact ? null : "Add"}
          </span>
        </div>
        <p className={cls("chip")}>
          Just added: 1 item
          <Icon icon={Cancel01Icon} size={14} />
        </p>
        <div className={cls("table")} data-collection>
          <div className={cls("thead")}>
            <span className={cls("cell-check")}>
              <Check on={false} />
            </span>
            {COLLECTION_HEAD.slice(0, compact ? 1 : 4).map((h) => (
              <span key={h} className={cls("th")}>
                {h}
              </span>
            ))}
          </div>
          <div className={cls("row")} data-target="new-row" data-arrive>
            <span className={cls("cell-check")}>
              <Check on={false} />
            </span>
            <span className={cls("cell-item")}>
              <span className={cls("thumb")}>
                <img src={FIGURE} alt="" draggable={false} data-on />
              </span>
              <span className={cls("item-text")}>
                <span className={cls("row-title")}>{TITLE}</span>
                <span className={cls("row-sub")}>MFC #{MFC_ID}</span>
              </span>
            </span>
            {compact ? null : (
              <>
                <span className={cls("cell")} data-on>
                  1/7
                </span>
                <span className={cls("cell")} data-on>
                  1
                </span>
                <span className={cls("cell")} data-on>
                  {priceOf(MIKU_SHAOHUA)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Browser({
  s,
  layout,
  rect,
}: {
  readonly s: S;
  readonly layout: Layout;
  readonly rect: (name: string) => Rect;
}) {
  const compact = layout === "compact";
  const trigger = rect("choose");
  const content = rect("add-content");
  const menuAt = { x: trigger.x - content.x, y: trigger.y - content.y + trigger.height + 4 };
  const pages: readonly Page[] = ["mfc", "add", "collection"];
  const url = <Swap texts={pages.map((page) => URLS[page])} on={pages.indexOf(s.page)} />;
  const viewport = (
    <div className={cls("viewport")}>
      <CatalogPage s={s} compact={compact} />
      <div className={cls("app-layer")} data-show={s.page !== "mfc" || undefined}>
        <AppHeader />
      </div>
      <AddPage s={s} compact={compact} menuAt={menuAt} />
      <CollectionPage s={s} compact={compact} />
      <Toast s={s} />
    </div>
  );
  if (!compact) {
    return (
      <Window url={url} className={cls("window")}>
        {viewport}
      </Window>
    );
  }
  return (
    <div className={`ss-window ${cls("panel")}`}>
      <div className="ss-window__bar">
        <span className="ss-window__url">{url}</span>
      </div>
      <div className="ss-window__body">{viewport}</div>
    </div>
  );
}

export function PickToAddDemo({ theme }: DemoProps): ReactNode {
  return (
    <Stage<S>
      width={960}
      height={440}
      compact={{ below: 560, width: 358, height: 440 }}
      initial={initial}
      poster={poster}
      script={script}
      play="once"
      theme={theme}
      cursor={{ at: REST }}
      className={`look-myakiba ${cls("root")}`}
    >
      {(s, rect, layout) => <Browser s={s} layout={layout} rect={rect} />}
    </Stage>
  );
}
