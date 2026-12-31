import type { OrderEdit } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import type { Saving } from "@/data/client";

export function orderTitleGiven(title: string): true | string {
  return title.trim() === "" ? "Order title cannot be empty" : true;
}

export type EditOrderField = <Field extends keyof OrderEdit>(
  field: Field,
  value: Order[Field],
) => Saving;

export function isOverdue(
  { status, releaseDate }: Pick<Order, "status" | "releaseDate">,
  today: string,
): boolean {
  if (status !== "Ordered" || releaseDate === null) return false;
  const periodLength = releaseDate.precision === "year" ? "YYYY".length : "YYYY-MM".length;
  return releaseDate.start.slice(0, periodLength) < today.slice(0, periodLength);
}
