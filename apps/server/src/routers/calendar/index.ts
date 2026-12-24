import { privateApi } from "@/boundary/private-api";
import { serve } from "@/domain/kernel";
import { calendarMoneyQuerySchema, calendarMonthSchema, calendarQuerySchema } from "./model";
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
  .get("/wishlist", (ctx) => serve(ctx, Calendar.wishlist, ctx.query), {
    query: calendarMonthSchema,
  });

export default calendarRouter;
