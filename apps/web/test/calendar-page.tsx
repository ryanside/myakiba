import { Route as calendarRoute } from "@/routes/(app)/calendar";
import type { CalendarMonthSummary } from "@myakiba/contracts/calendar/schema";
import type { CalendarMoney, CalendarResponse, WishlistRelease } from "@/queries/calendar";
import { openFileRoutes, stubFetch } from "./app-route";

export type CalendarAnswer =
  | CalendarResponse
  | CalendarMoney
  | readonly CalendarMonthSummary[]
  | readonly WishlistRelease[]
  | null;

export async function openCalendarPage(
  search: string,
  respond: (
    url: URL,
    method: string,
  ) => CalendarAnswer | Response | Promise<CalendarAnswer | Response>,
) {
  const requests: URL[] = [];
  stubFetch(async (request) => {
    const url = new URL(request.url);
    requests.push(url);
    const answer = await respond(url, request.method);
    return answer instanceof Response ? answer : Response.json(answer);
  });
  const opened = await openFileRoutes(`/calendar${search}`, [
    [calendarRoute, "/calendar", "/calendar"],
  ]);
  return { ...opened, requests };
}
