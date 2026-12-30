import { describe, expect, test } from "bun:test";
import { fireEvent, render, screen } from "@testing-library/react";
import { DataTablePagination, pageRange } from "./data-table-pagination";

const nextButton = () => screen.getByRole("button", { name: "Go to next page" });

function offsetRequestedBy(
  button: string,
  props: { totalCount: number; limit: number; offset: number },
) {
  let requested: number | undefined;
  render(<DataTablePagination {...props} onOffsetChange={(offset) => (requested = offset)} />);
  fireEvent.click(screen.getByRole("button", { name: button }));
  return requested;
}

describe("DataTablePagination", () => {
  test("a page past the end cannot go further", () => {
    render(
      <DataTablePagination
        totalCount={100}
        limit={24}
        offset={24 * 4999}
        onOffsetChange={() => {}}
      />,
    );
    expect(nextButton().hasAttribute("disabled")).toBe(true);
  });

  test("the last page cannot go further, and an earlier page can", () => {
    const { rerender } = render(
      <DataTablePagination totalCount={100} limit={24} offset={96} onOffsetChange={() => {}} />,
    );
    expect(nextButton().hasAttribute("disabled")).toBe(true);
    rerender(
      <DataTablePagination totalCount={100} limit={24} offset={72} onOffsetChange={() => {}} />,
    );
    expect(nextButton().hasAttribute("disabled")).toBe(false);
  });
});

describe("DataTablePagination past the end", () => {
  test("a one-page result offers its only page", () => {
    expect(offsetRequestedBy("1", { totalCount: 3, limit: 24, offset: 96 })).toBe(0);
  });

  test("an empty result offers page 1", () => {
    expect(offsetRequestedBy("1", { totalCount: 0, limit: 24, offset: 96 })).toBe(0);
  });

  test("previous goes to the last page with rows", () => {
    expect(
      offsetRequestedBy("Go to previous page", { totalCount: 100, limit: 24, offset: 24 * 9 }),
    ).toBe(96);
  });

  test("a one-page result on its own page shows no page controls", () => {
    render(<DataTablePagination totalCount={3} limit={24} offset={0} onOffsetChange={() => {}} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("pageRange", () => {
  test("names the rows on a page, and no rows on a page past the end", () => {
    expect(pageRange({ totalCount: 50, limit: 10, offset: 40 })).toBe("41–50 of 50");
    expect(pageRange({ totalCount: 5, limit: 10, offset: 100 })).toBe("0 of 5");
    expect(pageRange({ totalCount: 0, limit: 10, offset: 0 })).toBe("0 of 0");
  });
});

describe("DataTablePagination at an offset that is not a page start", () => {
  test("an offset past the rows of the only page offers page 1, not marked current", () => {
    expect(offsetRequestedBy("1", { totalCount: 5, limit: 24, offset: 10 })).toBe(0);
    expect(screen.getByRole("button", { name: "1" }).getAttribute("aria-current")).toBeNull();
  });

  test("an empty result at an offset inside page 1 offers page 1", () => {
    expect(offsetRequestedBy("1", { totalCount: 0, limit: 24, offset: 10 })).toBe(0);
  });

  test("previous from an offset past the rows of page 1 goes to page 1", () => {
    expect(offsetRequestedBy("Go to previous page", { totalCount: 5, limit: 24, offset: 10 })).toBe(
      0,
    );
  });
});

function offsetsOffered(props: { totalCount: number; limit: number; offset: number }): number[] {
  const offered: number[] = [];
  const { container, unmount } = render(
    <DataTablePagination {...props} onOffsetChange={(offset) => offered.push(offset)} />,
  );
  for (const button of container.querySelectorAll("button")) fireEvent.click(button);
  unmount();
  return offered;
}

test.each([0, 1, 4, 5, 12])("of %d rows, each can be reached from any offset", (totalCount) => {
  const unreachable: string[] = [];
  for (const limit of [1, 3, 5]) {
    for (let start = 0; start <= totalCount + limit; start++) {
      const reached = new Set([start]);
      for (const offset of reached)
        for (const next of offsetsOffered({ totalCount, limit, offset })) reached.add(next);
      for (let row = 0; row < totalCount; row++)
        if (![...reached].some((offset) => row >= offset && row < offset + limit))
          unreachable.push(`row ${row + 1} from offset ${start}, ${limit} a page`);
    }
  }
  expect(unreachable).toEqual([]);
});
