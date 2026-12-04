import { Link } from "@tanstack/react-router";
import type { ComponentProps } from "react";

export type RecordRef =
  | { readonly kind: "item"; readonly id: string; readonly externalId: number | null }
  | { readonly kind: "order"; readonly id: string }
  | { readonly kind: "list"; readonly id: string };

export function recordDestination(record: RecordRef) {
  switch (record.kind) {
    // A catalogue item opens by its MyFigureCollection id, and a custom item, which has none, by its own.
    case "item":
      return record.externalId === null
        ? ({ to: "/item/custom/$id", params: { id: record.id } } as const)
        : ({ to: "/item/$externalId", params: { externalId: record.externalId } } as const);
    case "order":
      return { to: "/orders/$id", params: { id: record.id } } as const;
    case "list":
      return { to: "/lists/$listId", params: { listId: record.id } } as const;
  }
}

export function RecordLink({
  record,
  ...props
}: Omit<ComponentProps<"a">, "href"> & { readonly record: RecordRef }): React.JSX.Element {
  return <Link {...recordDestination(record)} {...props} />;
}
