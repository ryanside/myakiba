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

test("a list that starts past its first row keeps its pager when every row fits on one page", () => {
  const offsets: number[] = [];
  render(
    <DataTablePagination
      totalCount={4}
      limit={5}
      offset={3}
      onOffsetChange={(offset) => offsets.push(offset)}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: /previous/iu }));
  expect(offsets).toEqual([0]);
});
