import { describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { QuickOption } from "@/lib/filter-fields";
import { QuickFilterChips } from "./quick-filter-chips";

type Search = { readonly chosen: readonly string[] };

const OPTIONS = ["Ordered", "Shipped", "Owned"].map((label): QuickOption<Search> => ({
  label,
  isOn: ({ chosen }) => chosen.includes(label),
  toggle: ({ chosen }) => ({
    chosen: chosen.includes(label) ? chosen.filter((other) => other !== label) : [...chosen, label],
  }),
}));

function Owner({ initial, isAll }: { readonly initial: string[]; readonly isAll?: boolean }) {
  const [filters, setFilters] = useState<Search>({ chosen: initial });
  return (
    <>
      <QuickFilterChips
        options={OPTIONS}
        filters={filters}
        isAll={isAll}
        toAll={() => ({ chosen: [] })}
        setFilters={(change) => setFilters((current) => ({ ...current, ...change(current) }))}
      />
      <output>{filters.chosen.join(",") || "none"}</output>
    </>
  );
}

const chip = (name: string) => screen.getByRole("button", { name });

describe("QuickFilterChips", () => {
  test("All is pressed while nothing is selected", () => {
    render(<Owner initial={[]} />);
    expect(chip("All").getAttribute("aria-pressed")).toBe("true");
    expect(chip("Shipped").getAttribute("aria-pressed")).toBe("false");
  });

  test("pressing an option from All selects only that option", async () => {
    render(<Owner initial={[]} />);
    await userEvent.click(chip("Shipped"));
    expect(screen.getByRole("status").textContent).toBe("Shipped");
    expect(chip("All").getAttribute("aria-pressed")).toBe("false");
  });

  test("a second press lifts only that option", async () => {
    render(<Owner initial={["Shipped", "Owned"]} />);
    await userEvent.click(chip("Shipped"));
    expect(screen.getByRole("status").textContent).toBe("Owned");
  });

  test("pressing All clears the selection", async () => {
    render(<Owner initial={["Shipped", "Owned"]} />);
    await userEvent.click(chip("All"));
    expect(screen.getByRole("status").textContent).toBe("none");
    expect(chip("All").getAttribute("aria-pressed")).toBe("true");
  });

  test("a filter that no chip shows leaves All unpressed, and All clears it", async () => {
    render(<Owner initial={["Elsewhere"]} isAll={false} />);
    expect(chip("All").getAttribute("aria-pressed")).toBe("false");
    await userEvent.click(chip("All"));
    expect(screen.getByRole("status").textContent).toBe("none");
  });
});
