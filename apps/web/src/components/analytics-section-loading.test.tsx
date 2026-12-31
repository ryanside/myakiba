import { expect, test } from "bun:test";
import { screen } from "@testing-library/react";
import { Route as analyticsSectionRoute } from "@/routes/(app)/analytics_.$sectionName";
import { openFileRoutes, stubFetch } from "../../test/app-route";

test("a figure that still loads puts no div inside a paragraph, which HTML does not allow", async () => {
  stubFetch(() => new Promise<Response>(() => {}));
  await openFileRoutes("/analytics/shops", [
    [analyticsSectionRoute, "/analytics_/$sectionName", "/analytics/$sectionName"],
  ]);
  await screen.findByPlaceholderText("Search shops...");
  expect(document.querySelectorAll("p div")).toHaveLength(0);
});
