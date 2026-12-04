import { Fragment } from "react";
import type { ListTarget } from "@myakiba/contracts/lists/schema";
import { RecordLink } from "@/components/record-link";
import { useReads } from "@/data/client";
import { lists, listsHolding, listTargetBatches } from "@/data/resources/lists";

export function InLists({
  targets,
}: {
  readonly targets: readonly ListTarget[];
}): React.JSX.Element | null {
  const reads = useReads(lists.targetOptions, listTargetBatches(targets));
  const answers = reads.flatMap(({ data }) => (data ? [data] : []));
  const holding = answers.length === reads.length ? listsHolding(answers) : [];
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
