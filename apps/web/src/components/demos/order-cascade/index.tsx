import { HugeiconsIcon } from "@hugeicons/react";
import MoreHorizontalIcon from "@hugeicons/core-free-icons/MoreHorizontalIcon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import { Menu, Popover, Roll, Stage, Window } from "@/components/stageshow/kit";
import type { Act, Rect } from "@/components/stageshow/kit";
import { DisclosureIcon } from "@/lib/icons";
import { Expand, OrderTitle, Paid, StatusDot, StatusValue } from "../app-parts";
import type { DemoProps } from "../demo-props";
import { KURISU, MIKU_SHAOHUA, MIKU_V3, SAYA, SOEJIMA, TETO, priceOf } from "../items";
import "./order-cascade.css";

type Status = "Ordered" | "Shipped" | "Owned";

type S = {
  readonly open: boolean;
  readonly order: Status;
  readonly items: readonly Status[];
};

const STATUSES: readonly Status[] = ["Ordered", "Shipped", "Owned"];

const ITEMS = [MIKU_V3, TETO, MIKU_SHAOHUA] as const;

const OTHER_ORDERS = [
  {
    title: "Winter scale figures",
    shop: "Solaris Japan",
    items: 2,
    fee: "$24.00",
    total: "$415.80",
    status: "Ordered",
    paid: false,
    images: [KURISU.src, SAYA.src],
  },
  {
    title: "Soejima art book + Teto",
    shop: "Mandarake",
    items: 2,
    fee: "$8.50",
    total: "$71.20",
    status: "Owned",
    paid: true,
    images: [SOEJIMA.src, TETO.src],
  },
] as const;

const OPEN_ORDER = {
  title: "Spring preorders",
  shop: "AmiAmi",
  items: 3,
  fee: "$38.50",
  total: "$551.99",
  images: ITEMS.map((item) => item.src),
};

const initial: S = { open: false, order: "Ordered", items: ["Ordered", "Ordered", "Ordered"] };
const poster: S = { open: false, order: "Shipped", items: ["Shipped", "Shipped", "Shipped"] };

const cls = (name: string) => `mk-order-cascade-${name}`;

/** Picks a status from the order's select, as a mouse does it. */
async function pick(a: Act<S>, to: Status) {
  await a.moveCursor({ at: "order-status", x: 0.78, y: 0.55 });
  await a.wait(180);
  await a.click({ at: "order-status", x: 0.78, y: 0.55 });
  a.put({ open: true });
  await a.wait(520);
  await a.moveCursor({ at: `opt-${to}`, x: 0.72, y: 0.55 }, { duration: 420 });
  await a.wait(260);
  await a.click({ at: `opt-${to}`, x: 0.72, y: 0.55 });
  a.put({ open: false });
  await a.wait(90);
  a.put({ order: to });
}

/** The items follow their order, top to bottom. */
async function cascade(a: Act<S>, to: Status) {
  await a.stagger(
    [0, 1, 2],
    (index) => {
      a.put((s) => ({ items: s.items.map((status, i) => (i === index ? to : status)) }));
    },
    70,
  );
}

async function script(a: Act<S>) {
  await a.wait(1100);
  a.mark("open");
  await pick(a, "Shipped");
  // Off the value so the roll reads, to empty space left of the item statuses
  const away = a.moveCursor("rest", { duration: 700 });
  await a.wait(650);
  a.mark("cascade");
  await cascade(a, "Shipped");
  await away;
  await a.wait(2600);
  a.mark("reset");
  await pick(a, "Ordered");
  const back = a.moveCursor("rest", { duration: 700 });
  await a.wait(650);
  await cascade(a, "Ordered");
  await back;
  await a.wait(1300);
}

function RollingStatus({ status }: { readonly status: Status }) {
  return (
    <StatusValue status={status}>
      <Roll className={cls("status-label")}>{status}</Roll>
    </StatusValue>
  );
}

function Check() {
  return <span className="mk-app-check" />;
}

function More() {
  return (
    <span className={cls("more")}>
      <HugeiconsIcon icon={MoreHorizontalIcon} size={16} strokeWidth={1.5} />
    </span>
  );
}

/** Where the list sits: the selected row's text over the trigger's value, as the app's select aligns it. */
function listPlacement(trigger: Rect, selected: number, stageWidth: number) {
  const width = 144;
  const inset = 4;
  const rowHeight = 30;
  const left = trigger.x - 2;
  const maxLeft = stageWidth - 24 - width;
  return {
    left: Math.min(left, maxLeft),
    top: trigger.y + trigger.height / 2 - inset - rowHeight * selected - rowHeight / 2,
    width,
  };
}

export function OrderCascadeDemo({ theme }: DemoProps) {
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
      cursor={{ at: { wide: "rest", compact: "rest" } }}
      className="look-myakiba mk-order-cascade"
    >
      {(s, rect, layout) => {
        const compact = layout === "compact";
        const trigger = rect("order-status");
        const selected = STATUSES.indexOf(s.order);
        const place = listPlacement(trigger, selected, compact ? 358 : 960);
        return (
          <>
            <Window className={cls("window")}>
              <div className={cls("body")}>
                <div className={`${cls("row")} ${cls("head")}`}>
                  <span className={cls("cell-check")}>
                    <Check />
                  </span>
                  <span className={cls("head-expand")} />
                  <span className={`mk-app-cell ${cls("head-order")}`}>Order</span>
                  <span className={`mk-app-cell ${cls("col-shop")}`}>Shop</span>
                  <span className={`mk-app-cell ${cls("num")} ${cls("col-items")}`}>Items</span>
                  <span className={`mk-app-cell ${cls("num")} ${cls("col-items")}`}>
                    Shipping Fee
                  </span>
                  <span className={`mk-app-cell ${cls("num")} ${cls("col-total")}`}>Total</span>
                  <span className="mk-app-cell">Status</span>
                  <span className={`mk-app-cell mk-app-paid ${cls("head-over-actions")}`}>
                    Paid
                  </span>
                </div>

                <div className={cls("row")}>
                  <span className={cls("cell-check")}>
                    <Check />
                  </span>
                  <Expand open />
                  <span className="mk-app-cell">
                    <OrderTitle title={OPEN_ORDER.title} images={OPEN_ORDER.images} />
                  </span>
                  <span className={`mk-app-cell ${cls("col-shop")}`}>{OPEN_ORDER.shop}</span>
                  <span className={`mk-app-cell ${cls("num")} ${cls("col-items")}`}>
                    {OPEN_ORDER.items}
                  </span>
                  <span className={`mk-app-cell ${cls("num")} ${cls("col-items")}`}>
                    {OPEN_ORDER.fee}
                  </span>
                  <span className={`mk-app-cell ${cls("num")} ${cls("col-total")}`}>
                    {OPEN_ORDER.total}
                  </span>
                  <span className="mk-app-cell">
                    <span
                      className={cls("trigger")}
                      data-target="order-status"
                      data-open={s.open || undefined}
                    >
                      <RollingStatus status={s.order} />
                      <span className={cls("chevron")}>
                        <HugeiconsIcon icon={DisclosureIcon} size={16} strokeWidth={2} />
                      </span>
                    </span>
                  </span>
                  <Paid paid />
                  <span className={cls("cell-more")}>
                    <More />
                  </span>
                </div>

                <div className={cls("sub")}>
                  <div className={cls("sub-card")}>
                    {ITEMS.map((item, i) => (
                      <div key={item.title} className={cls("sub-row")}>
                        <span className={cls("cell-check")}>
                          <Check />
                        </span>
                        <span className="mk-app-cell">
                          <span className={cls("item")}>
                            <img
                              className={cls("item-thumb")}
                              src={item.src}
                              alt=""
                              draggable={false}
                            />
                            <span className={cls("item-title")}>{item.title}</span>
                          </span>
                        </span>
                        <span className={`mk-app-cell ${cls("num")} ${cls("col-price")}`}>
                          {priceOf(item)}
                        </span>
                        <span className="mk-app-cell">
                          <span className={cls("trigger")} data-target={`item-status-${i}`}>
                            <RollingStatus status={s.items[i] ?? "Ordered"} />
                          </span>
                        </span>
                        <span className={cls("cell-more")}>
                          <More />
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {OTHER_ORDERS.map((order) => (
                  <div key={order.title} className={`${cls("row")} ${cls("other")}`}>
                    <span className={cls("cell-check")}>
                      <Check />
                    </span>
                    <Expand />
                    <span className="mk-app-cell">
                      <OrderTitle title={order.title} images={order.images} />
                    </span>
                    <span className={`mk-app-cell ${cls("col-shop")}`}>{order.shop}</span>
                    <span className={`mk-app-cell ${cls("num")} ${cls("col-items")}`}>
                      {order.items}
                    </span>
                    <span className={`mk-app-cell ${cls("num")} ${cls("col-items")}`}>
                      {order.fee}
                    </span>
                    <span className={`mk-app-cell ${cls("num")} ${cls("col-total")}`}>
                      {order.total}
                    </span>
                    <span className="mk-app-cell">
                      <span className={cls("trigger")}>
                        <RollingStatus status={order.status} />
                      </span>
                    </span>
                    <Paid paid={order.paid} />
                    <span className={cls("cell-more")}>
                      <More />
                    </span>
                  </div>
                ))}
              </div>
            </Window>

            <span className={cls("rest")} data-target="rest" aria-hidden />

            <Popover
              show={s.open}
              origin="center"
              className={cls("list")}
              style={{ left: place.left, top: place.top, width: place.width }}
            >
              <Menu
                className={cls("menu")}
                targets={STATUSES.map((status) => `opt-${status}`)}
                items={STATUSES.map((status) => (
                  <span key={status} className={cls("option")}>
                    <StatusDot status={status} />
                    <span>{status}</span>
                    {status === s.order ? (
                      <span className={cls("tick")}>
                        <HugeiconsIcon icon={Tick02Icon} size={16} strokeWidth={2} />
                      </span>
                    ) : null}
                  </span>
                ))}
              />
            </Popover>
          </>
        );
      }}
    </Stage>
  );
}
