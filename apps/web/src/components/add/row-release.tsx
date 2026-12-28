import { useEffect, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useRead, useReads } from "@/data/client";
import { items } from "@/data/resources/item";
import { formatReleaseDate } from "@/lib/date-display";
import { formatReleasePrice } from "@/lib/locale";
import type { AddController } from "./add-controller";
import type { DraftRow } from "./add-draft";
import { LabeledField } from "@/components/form-fields";
import type { AddItem } from "./commit-input";

type Release = NonNullable<AddItem["latestRelease"]>;

/** The release a row saves with, or `undefined` until the one it chose has loaded. */
export type RowRelease = AddItem["latestRelease"] | undefined;

const choseLatest = ({ overrides }: DraftRow, item: AddItem) =>
  overrides.releaseId === item.latestRelease?.id;

/**
 * The release each row saves with: its choice, else the Item's latest. A row with no choice reads
 * nothing, so a hundred untouched rows make no request. A choice is read even when the Item already
 * shows it, because a pick may have deleted it since.
 */
export function useRowReleases(
  rows: readonly DraftRow[],
  loadedItems: ReadonlyMap<string, AddItem>,
  dropStaleChoice: (itemId: string) => void,
) {
  const chosen = rows.filter((row) => row.overrides.releaseId !== undefined);
  const reads = useReads(
    items.releases,
    chosen.map((row) => row.itemId),
  );
  const found = chosen.map((row, index) => {
    const releases = reads[index]?.data?.releases;
    return {
      itemId: row.itemId,
      releases,
      release: releases?.find((release) => release.id === row.overrides.releaseId),
    };
  });
  useEffect(() => {
    for (const { itemId, releases, release } of found) {
      if (releases !== undefined && release === undefined) dropStaleChoice(itemId);
    }
  });
  const choices = new Map(found.map((choice) => [choice.itemId, choice]));
  const releaseOf = (row: DraftRow, item: AddItem): RowRelease => {
    const choice = choices.get(row.itemId);
    if (choice !== undefined && choice.releases === undefined && !choseLatest(row, item)) {
      return undefined;
    }
    return choice?.release ?? item.latestRelease;
  };
  const failedReads = chosen.flatMap((row, index) => {
    const read = reads[index];
    const item = loadedItems.get(row.itemId);
    return read?.isLoadingError && item && !choseLatest(row, item) ? [read] : [];
  });
  const refetchFailed = () => Promise.all(failedReads.map((read) => read.refetch()));
  return { releaseOf, failedRead: failedReads[0]?.error ?? null, refetchFailed };
}

function releaseFacts(release: Release, c: AddController): readonly string[] {
  return [
    formatReleaseDate(release.date, c.dateFormat),
    release.type,
    release.barcode,
    formatReleasePrice(release.price, release.priceCurrency, c.currency),
  ].filter((fact): fact is string => Boolean(fact));
}

/** A row's release, in the release's own currency. Its options load when the menu first opens. */
export function ReleaseField({
  row,
  item,
  release,
  c,
}: {
  readonly row: DraftRow;
  readonly item: AddItem;
  readonly release: RowRelease;
  readonly c: AddController;
}) {
  const { itemId } = row;
  const id = `add-release-${itemId}`;
  const [opened, setOpened] = useState(false);
  const { data, isLoading, error } = useRead(items.releases, itemId, { enabled: opened });
  const price = (option: Release) =>
    formatReleasePrice(option.price, option.priceCurrency, c.currency);

  return (
    <LabeledField
      id={id}
      className="grid-cols-[minmax(0,1fr)]"
      label={
        <>
          Release<span className="sr-only"> for {item.title}</span>
        </>
      }
    >
      <Select
        value={release?.id ?? ""}
        disabled={release === null}
        onOpenChange={(open) => {
          if (open) setOpened(true);
        }}
        onValueChange={(next) => {
          if (next) c.edit(itemId, { releaseId: next });
        }}
      >
        <SelectTrigger
          id={id}
          title={release ? releaseFacts(release, c).join(", ") : undefined}
          className="w-full"
        >
          <SelectValue placeholder={release === undefined ? "—" : "No release"}>
            {release ? (
              <span className="flex w-full min-w-0 items-center gap-3 text-muted-foreground tabular-nums @max-3xl/grid:gap-1.5 @max-3xl/grid:text-xs">
                <span className="shrink-0 font-medium text-foreground">
                  {formatReleaseDate(release.date, c.dateFormat)}
                </span>
                {release.type ? <span className="min-w-0 truncate">{release.type}</span> : null}
                {release.barcode ? (
                  <span className="min-w-0 truncate">#{release.barcode}</span>
                ) : null}
                {price(release) ? <span className="ms-auto shrink-0">{price(release)}</span> : null}
              </span>
            ) : null}
          </SelectValue>
        </SelectTrigger>
        <SelectContent
          alignItemWithTrigger={false}
          align="start"
          className="w-auto max-w-[calc(100vw-2rem)] min-w-(--anchor-width)"
        >
          {isLoading ? (
            <div className="flex items-center justify-center gap-2 px-3 py-4 text-sm text-muted-foreground">
              <Spinner className="size-4" />
              Loading releases…
            </div>
          ) : null}
          {error ? <div className="p-3 text-sm text-destructive">{error.message}</div> : null}
          {data?.releases.map((option) => (
            <SelectItem key={option.id} value={option.id} className="py-2.5">
              <span className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere] whitespace-normal">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium tabular-nums">
                    {formatReleaseDate(option.date, c.dateFormat)}
                  </span>
                  {option.type ? (
                    <span className="rounded bg-muted/60 px-1.5 py-px text-xs text-muted-foreground">
                      {option.type}
                    </span>
                  ) : null}
                </span>
                {option.barcode || price(option) ? (
                  <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground tabular-nums">
                    {price(option) ? <span>{price(option)}</span> : null}
                    {option.barcode ? <span>#{option.barcode}</span> : null}
                  </span>
                ) : null}
              </span>
            </SelectItem>
          ))}
          {data?.releases.length === 0 ? (
            <div className="px-3 py-4 text-center text-sm text-muted-foreground">
              No releases found
            </div>
          ) : null}
        </SelectContent>
      </Select>
    </LabeledField>
  );
}
