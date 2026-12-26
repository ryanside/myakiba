import { Route as calendarRoute } from "@/routes/(app)/calendar";
import type { CalendarMoney, CalendarResponse, WishlistRelease } from "@/queries/calendar";
import { openFileRoutes, stubFetch } from "./app-route";

export type CalendarAnswer = CalendarResponse | CalendarMoney | readonly WishlistRelease[] | null;

export async function openCalendarPage(
  search: string,
  respond: (url: URL, method: string) => CalendarAnswer,
) {
  const requests: URL[] = [];
  stubFetch((request) => {
    const url = new URL(request.url);
    requests.push(url);
    return Response.json(respond(url, request.method));
  });
  const opened = await openFileRoutes(`/calendar${search}`, [
    [calendarRoute, "/calendar", "/calendar"],
  ]);
  return { ...opened, requests };
}
