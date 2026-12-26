import { afterEach, describe, expect, test } from "bun:test";
import { Result } from "better-result";
import type { Saving } from "@/data/client";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import type { ReactElement } from "react";
import { ActionBar } from "@/components/ui/action-bar";
import { Toaster } from "@/components/ui/toast";
import { InlineCountCell } from "./inline-count-cell";
import { InlineCurrencyCell } from "./inline-currency-cell";
import { InlineNotesCell } from "./inline-notes-cell";
import { InlineTextCell } from "./inline-text-cell";

afterEach(() => {
  cleanup();
});

function recordedWrites<Value>() {
  const writes: Value[] = [];
  const onSubmit = async (value: Value) => {
    writes.push(value);
    return Result.ok();
  };
  return { writes, onSubmit };
}

type CellCase<Value> = {
  name: string;
  render: (onSubmit: (value: Value) => Saving) => ReactElement;
  trigger: string;
  open: (trigger: HTMLElement) => void;
  editor: () => HTMLElement;
  typed: string;
  saved: Value;
};

const textCell: CellCase<string> = {
  name: "text",
  render: (onSubmit) => <InlineTextCell label="Shop" value="AmiAmi" onSubmit={onSubmit} />,
  trigger: "AmiAmi, edit Shop",
  open: (trigger) => fireEvent.focus(trigger),
  editor: () => screen.getByRole("textbox", { name: "Shop" }),
  typed: "HLJ",
  saved: "HLJ",
};

const countCell: CellCase<number> = {
  name: "count",
  render: (onSubmit) => <InlineCountCell label="Count" value={2} onSubmit={onSubmit} />,
  trigger: "2, edit Count",
  open: (trigger) => fireEvent.click(trigger),
  editor: () => screen.getByRole("spinbutton", { name: "Count" }),
  typed: "3",
  saved: 3,
};

const currencyCell: CellCase<number> = {
  name: "currency",
  render: (onSubmit) => (
    <InlineCurrencyCell
      label="Price"
      value={1000}
      currency="USD"
      locale="en-US"
      onSubmit={onSubmit}
    />
  ),
  trigger: "$10.00, edit Price",
  open: (trigger) => fireEvent.click(trigger),
  editor: () => screen.getByRole("textbox", { name: "Price" }),
  typed: "25",
  saved: 2500,
};

describe.each([textCell, countCell, currencyCell] as CellCase<unknown>[])(
  "an inline $name cell",
  (cell) => {
    test("saves what was typed on Enter", async () => {
      const { writes, onSubmit } = recordedWrites<unknown>();
      render(cell.render(onSubmit));

      cell.open(screen.getByRole("button", { name: cell.trigger }));
      fireEvent.change(cell.editor(), { target: { value: cell.typed } });
      fireEvent.keyDown(cell.editor(), { key: "Enter" });

      await waitFor(() => expect(writes).toEqual([cell.saved]));
    });

    test("saves what was typed when focus leaves", async () => {
      const { writes, onSubmit } = recordedWrites<unknown>();
      render(cell.render(onSubmit));

      cell.open(screen.getByRole("button", { name: cell.trigger }));
      fireEvent.change(cell.editor(), { target: { value: cell.typed } });
      fireEvent.blur(cell.editor());

      await waitFor(() => expect(writes).toEqual([cell.saved]));
    });

    test("closes on Escape and saves nothing", async () => {
      const { writes, onSubmit } = recordedWrites<unknown>();
      render(cell.render(onSubmit));

      cell.open(screen.getByRole("button", { name: cell.trigger }));
      fireEvent.change(cell.editor(), { target: { value: cell.typed } });
      fireEvent.keyDown(cell.editor(), { key: "Escape" });

      await waitFor(() => expect(screen.getByRole("button", { name: cell.trigger })).toBeDefined());
      expect(writes).toEqual([]);
    });

    test.each(["Enter", "Escape"])("gives focus back to the closed cell on %s", async (key) => {
      const user = userEvent.setup({ delay: null });
      render(cell.render(async () => Result.ok()));

      cell.open(screen.getByRole("button", { name: cell.trigger }));
      await waitFor(() => expect(document.activeElement).toBe(cell.editor()));
      await user.keyboard(`{${key}}`);

      expect(document.activeElement).toBe(screen.getByRole("button", { name: cell.trigger }));
    });

    test("saves nothing on Enter when the value is unchanged", async () => {
      const { writes, onSubmit } = recordedWrites<unknown>();
      render(cell.render(onSubmit));

      cell.open(screen.getByRole("button", { name: cell.trigger }));
      fireEvent.keyDown(cell.editor(), { key: "Enter" });

      await waitFor(() => expect(screen.getByRole("button", { name: cell.trigger })).toBeDefined());
      expect(writes).toEqual([]);
    });
  },
);

describe("an inline text cell", () => {
  test("shows a dash for an empty value and names its trigger Empty", () => {
    render(<InlineTextCell label="Shop" value="" onSubmit={async () => Result.ok()} />);
    expect(screen.getByRole("button", { name: "Empty, edit Shop" }).textContent).toBe("—");
  });

  test("shows the validation error and saves nothing when the typed value fails validation", async () => {
    const { writes, onSubmit } = recordedWrites<string>();
    render(
      <Toaster>
        <InlineTextCell
          label="Title"
          value="Spring order"
          onSubmit={onSubmit}
          validate={(value) => (value.trim() === "" ? "Order title cannot be empty" : true)}
        />
      </Toaster>,
    );

    fireEvent.focus(screen.getByRole("button", { name: "Spring order, edit Title" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "  " } });
    fireEvent.keyDown(screen.getByLabelText("Title"), { key: "Enter" });

    expect(await screen.findByText("Order title cannot be empty")).toBeDefined();
    expect(writes).toEqual([]);
  });

  test("does not validate a value left unchanged", async () => {
    const checked: string[] = [];
    render(
      <InlineTextCell
        label="Title"
        value="Spring order"
        onSubmit={async () => Result.ok()}
        validate={(value) => {
          checked.push(value);
          return true;
        }}
      />,
    );

    fireEvent.focus(screen.getByRole("button", { name: "Spring order, edit Title" }));
    fireEvent.keyDown(screen.getByLabelText("Title"), { key: "Enter" });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Spring order, edit Title" })).toBeDefined(),
    );
    expect(checked).toEqual([]);
  });
});

describe("an inline currency cell", () => {
  test("shows a dash for zero when zero means unknown, and names its trigger Empty", () => {
    render(
      <InlineCurrencyCell
        label="Price"
        value={0}
        currency="USD"
        locale="en-US"
        zeroAsEmpty
        onSubmit={async () => Result.ok()}
      />,
    );
    expect(screen.getByRole("button", { name: "Empty, edit Price" }).textContent).toBe("—");
  });

  test("saves nothing when the field is cleared", async () => {
    const { writes, onSubmit } = recordedWrites<number>();
    render(
      <InlineCurrencyCell
        label="Price"
        value={1000}
        currency="USD"
        locale="en-US"
        onSubmit={onSubmit}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "$10.00, edit Price" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Price" }), { target: { value: "" } });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Price" }), { key: "Enter" });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "$10.00, edit Price" })).toBeDefined(),
    );
    expect(writes).toEqual([]);
  });
});

describe("Enter and Escape that belong to an input method", () => {
  test.each([
    ["Enter", { isComposing: true }],
    ["Escape", { isComposing: true }],
    ["Enter", { keyCode: 229 }],
  ])("%s with %o leaves the text cell open and saves nothing", async (key, marker) => {
    const { writes, onSubmit } = recordedWrites<string>();
    render(<InlineTextCell label="Title" value="Miku" onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("button", { name: "Miku, edit Title" }));
    const editor = screen.getByLabelText<HTMLInputElement>("Title");
    fireEvent.change(editor, { target: { value: "にほん" } });
    fireEvent.keyDown(editor, { key, ...marker });
    await Bun.sleep(5);
    expect(screen.getByLabelText<HTMLInputElement>("Title").value).toBe("にほん");
    expect(writes).toEqual([]);

    fireEvent.keyDown(editor, { key: "Enter" });
    await waitFor(() => expect(writes).toEqual(["にほん"]));
  });

  test("Escape leaves the Notes editor open", async () => {
    const { writes, onSubmit } = recordedWrites<string>();
    render(<InlineNotesCell value="" onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("button", { name: "Add notes, edit Notes" }));
    const editor = screen.getByLabelText("Notes");
    fireEvent.change(editor, { target: { value: "にほん" } });
    fireEvent.keyDown(editor, { key: "Escape", isComposing: true });
    await Bun.sleep(5);
    expect(screen.getByLabelText<HTMLTextAreaElement>("Notes").value).toBe("にほん");
    expect(writes).toEqual([]);
  });
});

describe("an inline count cell", () => {
  test("saves a field left empty as 1", async () => {
    const { writes, onSubmit } = recordedWrites<number>();
    render(<InlineCountCell label="Count" value={2} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole("button", { name: "2, edit Count" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "Count" }), { target: { value: "" } });
    expect((screen.getByRole("spinbutton", { name: "Count" }) as HTMLInputElement).value).toBe("");
    fireEvent.keyDown(screen.getByRole("spinbutton", { name: "Count" }), { key: "Enter" });

    await waitFor(() => expect(writes).toEqual([1]));
  });
});

type LiveCell = {
  readonly name: string;
  readonly cell: (changed: boolean, onSubmit: (value: string | number) => Saving) => ReactElement;
  readonly trigger: string;
  readonly typed: string;
  readonly opened: string;
};

const SHOPS = ["AmiAmi", "HLJ"];

const liveCells: readonly LiveCell[] = [
  {
    name: "title",
    cell: (changed, onSubmit) => (
      <InlineTextCell label="Title" value={changed ? "Beta" : "Alpha"} onSubmit={onSubmit} />
    ),
    trigger: "Alpha, edit Title",
    typed: "Gamma",
    opened: "Alpha",
  },
  {
    name: "Shop",
    cell: (changed, onSubmit) => (
      <InlineTextCell
        label="Shop"
        value={changed ? "HLJ" : "AmiAmi"}
        suggest={() => SHOPS}
        onSubmit={onSubmit}
      />
    ),
    trigger: "AmiAmi, edit Shop",
    typed: "Solaris",
    opened: "AmiAmi",
  },
  {
    name: "fee",
    cell: (changed, onSubmit) => (
      <InlineCurrencyCell
        label="Taxes"
        value={changed ? 2000 : 1000}
        currency="USD"
        locale="en-US"
        onSubmit={onSubmit}
      />
    ),
    trigger: "$10.00, edit Taxes",
    typed: "30",
    opened: "10",
  },
  {
    name: "Count",
    cell: (changed, onSubmit) => (
      <InlineCountCell label="Count" value={changed ? 3 : 2} onSubmit={onSubmit} />
    ),
    trigger: "2, edit Count",
    typed: "4",
    opened: "2",
  },
  {
    name: "Notes",
    cell: (changed, onSubmit) => (
      <InlineNotesCell value={changed ? "Box 2" : "Box 1"} onSubmit={onSubmit} />
    ),
    trigger: "Box 1, edit Notes",
    typed: "Box 3",
    opened: "Box 1",
  },
];

describe.each(liveCells)("a $name editor whose value changes under it", (cell) => {
  const openThenChange = () => {
    const { writes, onSubmit } = recordedWrites<string | number>();
    const { rerender } = render(cell.cell(false, onSubmit));
    fireEvent.click(screen.getByRole("button", { name: cell.trigger }));
    rerender(cell.cell(true, onSubmit));
    const label = cell.trigger.split(", edit ")[1] ?? "";
    const editor = screen.getByLabelText(label);
    return { writes, editor, closed: () => screen.findByRole("button", { name: /, edit / }) };
  };

  test("saves nothing when it is left untouched", async () => {
    const { writes, editor, closed } = openThenChange();
    fireEvent.blur(editor);
    await closed();
    expect(writes).toEqual([]);
  });

  test("saves nothing when the text it opened on is typed back", async () => {
    const { writes, editor, closed } = openThenChange();
    fireEvent.change(editor, { target: { value: cell.typed } });
    fireEvent.change(editor, { target: { value: cell.opened } });
    fireEvent.blur(editor);
    await closed();
    expect(writes).toEqual([]);
  });
});

function BesideActionBar({ cell }: { readonly cell: ReactElement }) {
  const [isSelected, setIsSelected] = useState(true);
  return (
    <>
      {cell}
      <ActionBar open={isSelected} onOpenChange={setIsSelected}>
        1 item selected
      </ActionBar>
    </>
  );
}

test.each(liveCells)(
  "Escape in an open $name editor closes it first, and only then the selection",
  async ({ cell, trigger }) => {
    const user = userEvent.setup({ delay: null });
    const { onSubmit } = recordedWrites<string | number>();
    render(<BesideActionBar cell={cell(false, onSubmit)} />);

    await user.click(screen.getByRole("button", { name: trigger }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: trigger })).toBeTruthy();
    expect(screen.getByRole("toolbar").hasAttribute("inert")).toBe(false);

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("toolbar")).toBeNull());
  },
);

test("a picked suggestion saves even when it is the Shop the editor opened on", async () => {
  const { writes, onSubmit } = recordedWrites<string>();
  const shopCell = (shop: string) => (
    <InlineTextCell label="Shop" value={shop} suggest={() => SHOPS} onSubmit={onSubmit} />
  );
  const { rerender } = render(shopCell("AmiAmi"));
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "AmiAmi, edit Shop" }));
  rerender(shopCell("HLJ"));
  await user.click(screen.getByLabelText("Shop"));
  await user.click(await screen.findByRole("option", { name: "AmiAmi" }));
  expect(writes).toEqual(["AmiAmi"]);
});
