import { calendarMonthSchema } from "@myakiba/contracts/calendar/schema";
import { privateApi } from "@/boundary/private-api";
import { serve } from "@/domain/kernel";
import { Dashboard } from "./module";

const dashboardRouter = privateApi("/dashboard")
  .get("/", (ctx) => serve(ctx, Dashboard.overview, {}))
  .get("/release-calendar", (ctx) => serve(ctx, Dashboard.releaseCalendar, ctx.query), {
    query: calendarMonthSchema,
  })
  .get("/monthly", (ctx) => serve(ctx, Dashboard.monthly, ctx.query), {
    query: calendarMonthSchema,
  });

export default dashboardRouter;
