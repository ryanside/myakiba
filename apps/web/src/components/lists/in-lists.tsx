import { Fragment } from "react";
import type { ListTarget } from "@myakiba/contracts/lists/schema";
import { RecordLink } from "@/components/record-link";
import { useListOptionsForTargetsQuery } from "@/hooks/use-lists";

/** Links each of the viewer's Lists that holds one of these targets. It shows nothing until one does. */
export function InLists({
  targets,
}: {
  readonly targets: readonly ListTarget[];
}): React.JSX.Element | null {
  const { data } = useListOptionsForTargetsQuery(targets, true);
  const holding = data?.lists.filter((list) => list.memberCount > 0) ?? [];
  if (holding.length === 0) return null;

  return (
    <p className="animate-data-in text-xs wrap-break-word text-muted-foreground">
      Lists:{" "}
      {holding.map((list, index) => (
        <Fragment key={list.id}>
          {index > 0 ? ", " : null}
          <RecordLink
            record={{ kind: "list", id: list.id }}
            className="text-foreground hover:underline"
          >
            {list.title}
          </RecordLink>
        </Fragment>
      ))}
    </p>
  );
}
