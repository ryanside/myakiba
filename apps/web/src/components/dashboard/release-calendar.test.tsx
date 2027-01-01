import { expect, test } from "bun:test";
import { QueryClientProvider } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import { createQueryClient } from "@/data/client";
import type { ReleaseItem } from "@/queries/dashboard";
import { renderInApp, stubFetch } from "../../../test/app-route";
import { ReleaseCalendar } from "./release-calendar";

const release = (title: string, releaseDate: ReleaseItem["releaseDate"]): ReleaseItem => ({
  releaseId: title,
  itemId: title,
  itemExternalId: null,
  title,
  image: null,
  category: "Prepainted",
  price: null,
  priceCurrency: null,
  releaseDate,
});

test("the Dashboard's release calendar ends with the releases that have no day yet", async () => {
  stubFetch(() =>
    Response.json({
      releaseCalendar: {
        releases: [
          release("Year Figure", { start: "2027-01-01", precision: "year" }),
          release("Month Figure", { start: "2027-01-01", precision: "month" }),
          release("Day Figure", { start: "2027-01-20", precision: "day" }),
        ],
      },
    }),
  );
  await renderInApp(
    <QueryClientProvider client={createQueryClient()}>
      <ReleaseCalendar currency="USD" month={1} year={2027} />
    </QueryClientProvider>,
  );

  const first = await screen.findByText("Wed, Jan 20");
  const text = first.closest(".animate-data-in")?.textContent ?? "";
  const shown = text.match(/Wed, Jan 20|Sometime in (?:January|2027)|(?:Day|Month|Year) Figure/gu);
  expect(shown).toEqual([
    "Wed, Jan 20",
    "Day Figure",
    "Sometime in January",
    "Month Figure",
    "Sometime in 2027",
    "Year Figure",
  ]);
});
