import {
  calendarMoneyQuerySchema,
  calendarMonthSchema,
  calendarMonthsQuerySchema,
  calendarQuerySchema,
} from "@myakiba/contracts/calendar/schema";
import { privateApi } from "@/boundary/private-api";
import { serve } from "@/domain/kernel";
import { Calendar } from "./module";

const calendarRouter = privateApi("/calendar")
  .get(
    "/",
    (ctx) =>
      ctx.query.view === "items"
        ? serve(ctx, Calendar.items, ctx.query)
        : serve(ctx, Calendar.orders, ctx.query),
    { query: calendarQuerySchema },
  )
  .get("/money", (ctx) => serve(ctx, Calendar.money, ctx.query), {
    query: calendarMoneyQuerySchema,
  })
  .get("/months", (ctx) => serve(ctx, Calendar.months, ctx.query), {
    query: calendarMonthsQuerySchema,
  })
  .get("/wishlist", (ctx) => serve(ctx, Calendar.wishlist, ctx.query), {
    query: calendarMonthSchema,
  });

export default calendarRouter;
