import { expect, test } from "bun:test";
import { render } from "@testing-library/react";
import { activeChips } from "@/lib/filter-chips";
import { stubLoadedFonts } from "../../../../test/stage";
import { PickToAddDemo } from ".";

stubLoadedFonts();

test("the Collection it ends on names its filter with the app's chip", () => {
  const [chip] = activeChips(
    { ids: ["c-1"] },
    {
      currency: "USD",
      locale: "en-US",
      dateFormat: "MM/DD/YYYY",
      entryName: String,
      today: "2026-03-15",
      presetsOf: () => [],
    },
  );
  const { container } = render(<PickToAddDemo theme="dark" />);
  const shown = container.querySelector(".mk-pick-to-add-chip");
  expect(shown?.textContent).toBe(chip?.text ?? "");
  expect(shown?.querySelectorAll("svg")).toHaveLength(1);
});
