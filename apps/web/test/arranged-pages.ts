import { spyOn } from "bun:test";
import type { RouteComponent } from "@tanstack/react-router";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import { ordersPageSearchSchema } from "@myakiba/contracts/orders/schema";
import { Route as CollectionRoute } from "@/routes/(app)/collection";
import { Route as OrderRoute } from "@/routes/(app)/orders_.$id";
import { Route as OrdersRoute } from "@/routes/(app)/orders";

export const ORDER_PAGES = [
  {
    path: "/orders",
    component: OrdersRoute.options.component as RouteComponent,
    validateSearch: ordersPageSearchSchema,
  },
  {
    path: "/orders_/$id",
    component: OrderRoute.options.component as RouteComponent,
    validateSearch: ordersPageSearchSchema,
  },
] as const;

/** Every page whose list has a Manual Order. */
export const ARRANGED_PAGES = [
  ...ORDER_PAGES,
  {
    path: "/collection",
    component: CollectionRoute.options.component as RouteComponent,
    validateSearch: collectionSearchSchema,
  },
] as const;

const ROW_HEIGHT = 40;

/** Lays the table's rows out one under the other, until its `mockRestore`. */
export const stubRowLayout = () =>
  spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function getBoundingClientRect(this: HTMLElement) {
      const row = this.closest<HTMLElement>("tbody[data-index]");
      if (row) return new DOMRect(0, Number(row.dataset["index"]) * ROW_HEIGHT, 900, ROW_HEIGHT);
      // dnd-kit lays what is in hand over the row it left, inside the page's one fixed box.
      const box = this.parentElement?.style;
      if (box?.position !== "fixed") return new DOMRect();
      const [, y = "0"] = /translate3d\([^,]+, (-?[\d.]+)px/u.exec(box.transform) ?? [];
      return new DOMRect(0, Number.parseFloat(box.top) + Number(y), 900, ROW_HEIGHT);
    },
  );
