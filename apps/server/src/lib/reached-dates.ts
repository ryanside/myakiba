import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import * as z from "zod";
import type { collection, order } from "@myakiba/db/schema/figure";
import type { OrderStatus } from "@myakiba/contracts/shared/types";

/**
 * The collector's local calendar day, which only their browser knows. Postgres has no year zero,
 * so a day in it is refused here and never reaches the date cast.
 */
export const todayQuerySchema = z.object({
  today: z.iso.date().refine((day) => !day.startsWith("0000")),
});

type DateField = "paymentDate" | "shippingDate" | "collectionDate";

type Written = { readonly [Field in DateField]?: string | null } & {
  readonly status?: OrderStatus;
  readonly paid?: boolean;
};

type ReachedDates = { readonly [Field in DateField]?: SQL<string | null> };

export function reachedDates(
  table: typeof order | typeof collection,
  written: Written,
  today: string,
): ReachedDates {
  const dated = (field: DateField, reaches: SQL) => {
    const sent = written[field];
    if (sent !== undefined && sent !== null) return {};
    const kept = sent === null ? sql`NULL::date` : sql`${table[field]}`;
    return {
      [field]: sql<
        string | null
      >`CASE WHEN ${reaches} THEN COALESCE(${kept}, ${today}::date) ELSE ${kept} END`,
    };
  };
  return {
    ...(written.status === "Shipped" && dated("shippingDate", sql`${table.status} <> 'Shipped'`)),
    ...(written.status === "Owned" && dated("collectionDate", sql`${table.status} <> 'Owned'`)),
    ...(written.paid === true && "paid" in table && dated("paymentDate", sql`NOT ${table.paid}`)),
  };
}
