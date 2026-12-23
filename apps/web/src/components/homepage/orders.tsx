import { lazy } from "react";
import { CustomsFeesDemo } from "@/components/demos/customs-fees";
import { OrderCascadeDemo } from "@/components/demos/order-cascade";
import { OrderLifecycleDemo } from "@/components/demos/order-lifecycle";
import { HomeSection, INSET, SectionHead, TileRow } from "@/components/homepage/kit";
import type { TileItem } from "@/components/homepage/kit";
import { PageWindow } from "@/components/homepage/page-window";
import { cn } from "@/lib/utils";

const Counter = lazy(() => import("@/components/homepage/backdrop/counter"));

const TILES: readonly [TileItem, TileItem, TileItem] = [
  {
    sign: "orange",
    Demo: OrderCascadeDemo,
    title: "Update an order once",
    caption: "Its items get the same status, shop, dates and shipping method.",
  },
  {
    sign: "lime",
    Demo: OrderLifecycleDemo,
    title: "Follow a preorder from Ordered to Owned",
    caption: "Paid is separate from Ordered, Shipped and Owned.",
  },
  {
    sign: "cyan",
    Demo: CustomsFeesDemo,
    title: "Add fees as they come in",
    caption: "Customs, shipping and taxes count toward what you’ve spent.",
  },
];

export function Orders() {
  return (
    <>
      <HomeSection id="orders" labelledBy="orders-title" tone="light" scene={<Counter />}>
        <SectionHead
          id="orders-title"
          title="Group items into orders with their fees."
          align="center"
        >
          Keep items bought together with their shipping, taxes, duties and tariffs.
        </SectionHead>
        <div className={cn(INSET, "px-2 pb-[25.5rem] lg:pb-[31.5rem]")}>
          <PageWindow name="orders" />
        </div>
      </HomeSection>
      <HomeSection labelledBy="orders-title">
        <TileRow tiles={TILES} className="pt-16 md:pt-24 lg:pt-28" />
      </HomeSection>
    </>
  );
}
