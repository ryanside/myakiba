import type { ReactNode } from "react";
import type { CellContext } from "@tanstack/react-table";
import type { Saving } from "@/data/client";
import { usePendingValue } from "@/hooks/use-pending-value";

type PendingCellRender<TRow> = (
  context: CellContext<TRow, unknown>,
  isPending: boolean,
) => ReactNode;

type WithPending<TRow> = (
  render: PendingCellRender<TRow>,
) => (context: CellContext<TRow, unknown>) => ReactNode;

// Cells read pending state from context, not from the column defs, so the defs stay stable and
// flexRender keeps each cell mounted while its row saves.
export function withRowPending<TRow, TKey>(
  useIsPending: () => (key: TKey) => boolean,
  keyOf: (row: TRow) => TKey,
): WithPending<TRow> {
  return (render) =>
    function PendingCell(context) {
      const isPending = useIsPending();
      return render(context, isPending(keyOf(context.row.original)));
    };
}

interface CellEdit<TValue> {
  readonly disabled: boolean;
  readonly onSubmit: (value: TValue) => Saving;
}

type SaveField<TRow> = (row: TRow, field: keyof TRow, value: TRow[keyof TRow]) => Saving;

type FieldCell<TRow> = <TField extends keyof TRow>(
  field: TField,
  render: (row: TRow, edit: CellEdit<TRow[TField]>) => ReactNode,
) => (context: CellContext<TRow, unknown>) => ReactNode;

/** A cell of a row that already holds its unsaved edits, as an Order does. */
export function editableCell<TRow>(
  withPending: WithPending<TRow>,
  save: SaveField<TRow>,
): FieldCell<TRow> {
  return (field, render) =>
    withPending(({ row }, isPending) =>
      render(row.original, {
        disabled: isPending,
        onSubmit: (value) => save(row.original, field, value),
      }),
    );
}

/** A cell of a row that holds only what is saved. The cell itself shows its edit until it saves. */
export function cellHoldingItsEdit<TRow>(
  withPending: WithPending<TRow>,
  save: SaveField<TRow>,
): FieldCell<TRow> {
  return (field, render) => {
    const HoldingCell: PendingCellRender<TRow> = ({ row }, isPending) => {
      const [value, onSubmit] = usePendingValue(row.original[field], (next) =>
        save(row.original, field, next),
      );
      return render({ ...row.original, [field]: value }, { disabled: isPending, onSubmit });
    };
    return withPending(HoldingCell);
  };
}
