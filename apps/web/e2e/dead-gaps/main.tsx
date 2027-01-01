import "@/fonts/fonts.css";
import "./dead-gaps.css";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { Result } from "better-result";
import { MotionGlobalConfig } from "motion/react";
import ReactDOM from "react-dom/client";
import { CalendarDayPicker } from "@/components/calendar/calendar-day-picker";
import { monthsAround } from "@/components/calendar/calendar-months";
import type { CalendarRelease } from "@/components/calendar/calendar-releases";
import { CalendarYearStrip } from "@/components/calendar/calendar-year-strip";
import { DataTablePagination } from "@/components/data-table/data-table-pagination";
import { SavedFillMenu } from "@/components/fill/saved-fill-menu";
import { MainLinks } from "@/components/homepage/nav-parts";
import { ORDERS_FILTERS } from "@/components/orders/orders-filters";
import { QuickFilterChips } from "@/components/quick-filter-chips";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ViewToggle } from "@/components/ui/view-toggle";
import { createQueryClient } from "@/data/client";

MotionGlobalConfig.skipAnimations = true;
document.documentElement.classList.add("dark");

const ignore = () => {};
const FILL_ROWS = [
  { target: "collection", ids: new Set(["row1"]), onFill: async () => Result.ok() },
] as const;

const SHOWN = new Set(["Ordered", "Shipped", "Owned", "Overdue"]);
const FOUR_PILLS = ORDERS_FILTERS.quickOptions.filter(({ label }) => SHOWN.has(label));

const JUNE = { month: 6, year: 2026 };
const NEIGHBORING_DAYS = ["02", "03", "09"].map((day): CalendarRelease => {
  const releaseDate = { start: `2026-06-${day}`, precision: "day" } as const;
  const item = {
    releaseId: day,
    itemId: day,
    itemExternalId: null,
    title: day,
    image: null,
    category: null,
    price: null,
    priceCurrency: null,
    releaseDate,
  };
  return { kind: "item", key: day, date: releaseDate, item, wishlisted: false };
});

function Page() {
  return (
    <main className="flex flex-col items-start gap-8 p-8">
      <div data-testid="view toggle">
        <ViewToggle modes={["table", "grid", "gallery"]} value="grid" onValueChange={ignore} />
      </div>
      <div data-testid="wrapped filter chips" className="w-56">
        <QuickFilterChips
          options={FOUR_PILLS}
          filters={{}}
          toAll={ORDERS_FILTERS.withoutPills}
          setFilters={ignore}
        />
      </div>
      <div data-testid="outlined toggles">
        <ToggleGroup variant="outline" spacing={1}>
          <ToggleGroupItem value="day">Day first</ToggleGroupItem>
          <ToggleGroupItem value="month">Month first</ToggleGroupItem>
        </ToggleGroup>
      </div>
      <div data-testid="pagination">
        <DataTablePagination totalCount={90} limit={10} offset={30} onOffsetChange={ignore} />
      </div>
      <div data-testid="line tabs">
        <Tabs value="artists">
          <TabsList variant="line">
            <TabsTrigger value="artists">Artists</TabsTrigger>
            <TabsTrigger value="companies">Companies</TabsTrigger>
            <TabsTrigger value="origins">Origins</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <div data-testid="calendar months" className="w-96">
        <CalendarYearStrip
          months={monthsAround([], JUNE).year.slice(0, 8)}
          isLoaded
          shownMonth={JUNE.month}
          countsOrders={false}
          onChangeMonth={ignore}
        />
      </div>
      <div data-testid="calendar days">
        <CalendarDayPicker
          shown={JUNE}
          releases={NEIGHBORING_DAYS}
          selectedDays={new Set([3])}
          onToggleDay={ignore}
        />
      </div>
      <div data-testid="homepage links">
        <MainLinks />
      </div>
      <SavedFillMenu rows={FILL_ROWS} currency="USD" trigger={<Button>Fill</Button>} />
    </main>
  );
}

const router = createRouter({
  routeTree: createRootRoute({ component: Page }),
  history: createMemoryHistory(),
});

const root = document.querySelector("#app");
if (!root) throw new Error("The harness has no #app");
ReactDOM.createRoot(root).render(
  <QueryClientProvider client={createQueryClient()}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
