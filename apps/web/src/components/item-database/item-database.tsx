import { useLoadMore, useRootedInfiniteRead, withoutRepeats } from "@/data/client";
import { searches } from "@/data/resources/search";
import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { ArchiveSearchIcon } from "@/components/icons/archive-search-icon";
import type { ReactNode } from "react";
import { InfiniteListStatus } from "@/components/lists/infinite-list-status";
import { SearchPill } from "@/components/search-pill";
import { LoadError, STATE_ICON_CLASS_NAME, STATE_PANEL_CLASS_NAME } from "@/components/page-states";
import { MediaViewCollection, MediaViewSkeletons } from "@/components/media-tile";
import { PageHeader } from "@/components/page-header";
import { formatCount } from "@/lib/list-text";
import { ReleaseItemTile } from "@/components/release-item-tile";
import { AddLink } from "@/components/add/add-link";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { ViewToggle } from "@/components/ui/view-toggle";
import { VIEW_PREFERENCES, useViewPreference } from "@/lib/layout-preferences";
import { useUserPreferences } from "@/hooks/use-user-preferences";

const itemsRoute = getRouteApi("/(app)/items");

export function ItemDatabase(): React.JSX.Element {
  const search = itemsRoute.useSearch();
  const navigate = useNavigate();
  const { currency, dateFormat } = useUserPreferences();
  const [viewMode, setViewMode] = useViewPreference(VIEW_PREFERENCES.itemDatabase);
  const itemsQuery = useRootedInfiniteRead(searches.itemDatabasePages, search);
  const {
    data,
    isPending,
    isLoadingError,
    error,
    isRefetching,
    isRefetchError,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = itemsQuery;
  const loadMore = useLoadMore(itemsQuery);

  const items = withoutRepeats(
    data?.pages.flatMap((page) => page.items) ?? [],
    (item) => item.itemId,
  );
  const totalCount = data?.pages.at(-1)?.totalCount ?? 0;
  let results: ReactNode;

  if (isPending) {
    results = <MediaViewSkeletons viewMode={viewMode} count={viewMode === "list" ? 8 : 15} />;
  } else if (isLoadingError) {
    results = <LoadError title="Couldn't load the Item Database" error={error} />;
  } else if (items.length === 0) {
    results = (
      <Empty className={STATE_PANEL_CLASS_NAME}>
        <EmptyHeader>
          <EmptyMedia className={STATE_ICON_CLASS_NAME}>
            <ArchiveSearchIcon className="size-5" aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>No items found.</EmptyTitle>
          {search.query ? (
            <EmptyDescription>Nothing matches “{search.query}”.</EmptyDescription>
          ) : null}
        </EmptyHeader>
      </Empty>
    );
  } else {
    results = (
      <MediaViewCollection viewMode={viewMode}>
        {items.map((item) => (
          <ReleaseItemTile
            key={item.itemId}
            item={item}
            destination={{ kind: "item", id: item.itemId, externalId: item.externalId }}
            viewMode={viewMode}
            currency={currency}
            dateFormat={dateFormat}
            className="animate-data-in"
          />
        ))}
      </MediaViewCollection>
    );
  }

  return (
    <>
      <PageHeader
        title="Item Database"
        meta={isPending || isLoadingError ? null : formatCount(totalCount, "Item", "Items")}
      />

      <div className="flex w-full flex-wrap items-center gap-2">
        <SearchPill
          value={search.query ?? ""}
          onChange={(value) =>
            navigate({
              to: ".",
              search: { query: value || undefined },
              replace: true,
            })
          }
          placeholder="Search by title, MFC ID, or entry"
          aria-label="Search the Item Database"
          className="flex-1 sm:max-w-sm"
        />
        <div className="ml-auto flex items-center gap-2">
          <ViewToggle
            modes={VIEW_PREFERENCES.itemDatabase.modes}
            value={viewMode}
            onValueChange={setViewMode}
          />
          <AddLink search={{ to: "none" }} />
        </div>
      </div>

      {results}

      <InfiniteListStatus
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        isFetchNextPageError={isFetchNextPageError || isRefetchError}
        disabled={isRefetching}
        onLoadMore={loadMore}
      />
    </>
  );
}
