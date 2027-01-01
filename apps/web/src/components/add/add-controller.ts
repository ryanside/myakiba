import { useLocation, useNavigate, getRouteApi } from "@tanstack/react-router";
import type { NavigateOptions } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "@/components/ui/toast";
import { useRead, useReads, useResourceMutation } from "@/data/client";
import { add, useCommitAdd, usePickIntake } from "@/data/resources/add";
import { lists } from "@/data/resources/lists";
import { orders } from "@/data/resources/orders";
import { setWishlistMembership } from "@/data/resources/wishlist";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import type { AddSearch as AddSearchParams } from "@/lib/add-search";
import { ApiNotFound } from "@/lib/errors/api-not-found";
import { pickFailureCopy } from "@/lib/pick-failure";
import { useAddDraft, useKeptForm } from "./add-draft";
import type { RowOverrides } from "./add-draft";
import type { CommitAnswer } from "./commit-button";
import { defaultOrderTitle, destinationOf, orderFieldId, removeButtonId } from "./commit-input";
import type { AddItem, CommitIssue, CommitRow, Destination, DestinationForm } from "./commit-input";
import { focusMain, showCommitToast } from "./commit-toast";
import type { CommitOutcome } from "./commit-toast";
import { useRowReleases } from "./row-release";

const appRouteApi = getRouteApi("/(app)");

declare module "@tanstack/react-router" {
  interface HistoryState {
    readonly presetTaken?: boolean;
  }
}

type ItemsLookup = "loading" | "failed" | "found";

export function useAddController(search: AddSearchParams) {
  const { session } = appRouteApi.useRouteContext();
  const { emailVerified, email } = session.user;
  const { currency, dateFormat } = useUserPreferences();
  const navigate = useNavigate();
  const presetTaken = useLocation({ select: ({ state }) => state.presetTaken === true });
  const {
    rows,
    waiting,
    form: formState,
    ownForm,
    dispatch,
    setForm: setFormState,
    clearCommitted: clearDraft,
  } = useAddDraft({ item: search.item, to: search.to, arriving: !presetTaken });
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const [searchOpen, setSearchOpen] = useState(Boolean(search.q));
  const [issues, setIssues] = useState<readonly CommitIssue[]>([]);
  const [announcement, setAnnouncement] = useState("");
  const { isPendingOnAnyPage: sending } = useCommitAdd(session.user.id);
  const justCleared = useRef(false);
  const membership = useResourceMutation(setWishlistMembership);

  const landedPicks = useRef(new Set<string>());
  const intake = usePickIntake({
    emailVerified,
    onSaved: (itemIds) => {
      dispatch({ type: "add", itemIds });
      for (const itemId of itemIds) landedPicks.current.add(itemId);
      const { size } = landedPicks.current;
      setAnnouncement(
        size === 1 ? "A picked item is ready to add" : `${size} picked items are ready to add`,
      );
    },
  });

  const [emptied, setEmptied] = useState(false);
  const hasRows = rows.length + intake.rows.length > 0;
  const mayStillGetPicks = !(intake.answered || emptied);
  useKeptForm(session.user.id, ownForm, hasRows || mayStillGetPicks);

  const hasPreset = search.item !== undefined || (search.to !== undefined && !presetTaken);
  useEffect(() => {
    if (!hasPreset) return;
    void navigate({
      to: ".",
      search: ({ item: _item, ...rest }) => rest,
      state: { presetTaken: true },
      replace: true,
    } as NavigateOptions);
  }, [hasPreset, navigate]);

  const rowItemIds = rows.map((row) => row.itemId);
  const draftItemIds: ReadonlySet<string> = new Set([...rowItemIds, ...waiting]);
  const {
    data: itemData,
    isPending: itemsPending,
    isPlaceholderData: itemsStale,
    error: itemsError,
    refetch: refetchItems,
  } = useRead(add.items, rowItemIds);
  const itemsLoading = rowItemIds.length > 0 && (itemsPending || itemsStale);
  const items: ReadonlyMap<string, AddItem> = new Map(
    (itemData?.items ?? []).map((item) => [item.itemId, item]),
  );
  const itemsReadError =
    itemsError !== null && rows.some((row) => !items.has(row.itemId)) ? itemsError : null;
  const lookup = lookupOf(itemsLoading, itemsReadError !== null);

  const presetOrderId =
    formState.kind === "order" &&
    formState.order.kind === "existing" &&
    formState.order.order?.title === null
      ? formState.order.order.id
      : null;
  const presetOrder = useRead(orders.detail, presetOrderId ?? "", {
    enabled: presetOrderId !== null,
  });
  const presetOrderGone = ApiNotFound.is(presetOrder.error);
  const orderReadError = presetOrder.isLoadingError && !presetOrderGone ? presetOrder.error : null;
  const resolveOrder = (): DestinationForm["order"] => {
    if (presetOrderId === null) return formState.order;
    if (presetOrderGone) return { kind: "existing", order: null };
    return presetOrder.data
      ? { kind: "existing", order: { id: presetOrderId, title: presetOrder.data.title } }
      : formState.order;
  };
  const listReads = useReads(
    lists.chosen,
    formState.lists.map(({ id }) => id),
  );
  const resolvedForm: DestinationForm = {
    ...formState,
    order: resolveOrder(),
    lists: formState.lists.filter((_, index) => !ApiNotFound.is(listReads[index]?.error)),
  };
  const destination = destinationOf(resolvedForm);

  const selectedRows = rows.flatMap((row) => {
    const item = items.get(row.itemId);
    return row.selected && item ? [{ row, item }] : [];
  });
  const countedRows = itemsLoading ? rows : rows.filter((row) => items.has(row.itemId));
  const savingPicks = intake.rows.filter((pick) => pick.state === "saving").length;
  const rowCount = countedRows.length + savingPicks;
  const selectedCount = countedRows.filter((row) => row.selected).length + savingPicks;
  const hasItems = rows.length + savingPicks > 0;
  const pending = itemsLoading || savingPicks > 0;
  const commitRows: readonly CommitRow[] = selectedRows.map(({ row, item }) => ({
    row,
    title: item.title,
  }));
  const newOrderTitle = defaultOrderTitle(commitRows.map(({ title }) => title));
  const { releaseOf, failedRead, refetchFailed } = useRowReleases(rows, items, (itemId) =>
    dispatch({ type: "edit", itemId, overrides: { releaseId: undefined } }),
  );
  const releasesReadError = formState.kind === "none" ? null : failedRead;
  const failedPicks = intake.rows.filter((pick) => pick.state === "failed").length;
  const unverifiedPick = intake.rows.some(
    (pick) => pick.state === "failed" && pick.reason.kind === "unverified",
  );

  const retryItems = async () => {
    searchTrigger.current?.focus();
    await refetchItems();
  };

  const retryReleases = async () => {
    searchTrigger.current?.focus();
    await refetchFailed();
  };

  const retryOrder = async () => {
    document.querySelector<HTMLElement>(`#${orderFieldId("existing")}`)?.focus();
    await presetOrder.refetch();
  };

  const select = (itemId: string, selected: boolean) =>
    dispatch({ type: "select", itemId, selected });

  const selectAll = (selected: boolean) => dispatch({ type: "select-all", selected });

  const edit = (itemId: string, overrides: RowOverrides) => {
    setIssues([]);
    dispatch({ type: "edit", itemId, overrides });
  };

  const bulkEdit = (itemIds: readonly string[], overrides: RowOverrides) => {
    setIssues([]);
    for (const itemId of itemIds) dispatch({ type: "edit", itemId, overrides });
  };

  const handleRemove = (itemId: string, neighbourId: string | undefined) => {
    flushSync(() => {
      dispatch({ type: "remove", itemIds: [itemId] });
      setEmptied(rows.length === 1);
    });
    const neighbour =
      neighbourId === undefined
        ? null
        : document.querySelector<HTMLElement>(`[id="${removeButtonId(neighbourId)}"]`);
    (neighbour ?? searchTrigger.current)?.focus();
    landedPicks.current.delete(itemId);
    setAnnouncement(`Removed ${items.get(itemId)?.title ?? "the row"}`);
  };

  const handleDiscardPick = async (mfcItemId: Parameters<typeof intake.discard>[0]) => {
    const discarded = await intake.discard(mfcItemId);
    if (discarded.isErr()) {
      toast.add({
        type: "error",
        title: "Couldn't discard this item",
        description: pickFailureCopy(discarded.error, mfcItemId).text,
      });
    }
  };

  const clearCommitted = (itemIds: readonly string[]) => {
    clearDraft(itemIds);
    for (const itemId of itemIds) landedPicks.current.delete(itemId);
    setAnnouncement("");
    setIssues([]);
    justCleared.current = true;
  };

  useEffect(() => {
    if (!justCleared.current) return;
    justCleared.current = false;
    if (search.returnTo !== undefined && rows.length === 0 && intake.rows.length === 0) {
      const goBack = async (href: string) => {
        await navigate({ href, replace: true });
        focusMain();
      };
      void goBack(search.returnTo);
      return;
    }
    searchTrigger.current?.focus();
  });

  const showSaved = (outcome: Omit<CommitOutcome, "wishlisted">) => {
    const wishlisted = new Set(
      selectedRows.flatMap(({ item }) => (item.wishlisted ? [item.itemId] : [])),
    );
    showCommitToast({ ...outcome, wishlisted }, navigate, ({ itemId, externalId }) =>
      membership.run({ itemId, itemExternalId: externalId, wishlisted: false }),
    );
  };

  const committed = (answer: CommitAnswer) => {
    clearCommitted(answer.committed.map(({ itemId }) => itemId));
    showSaved({
      ownership: destination.ownership ?? { kind: "none" },
      orderTitle: orderTitleOf(destination, newOrderTitle),
      wishlist: destination.wishlist,
      lists: destination.lists,
      answer,
    });
  };

  const done = () => {
    clearCommitted(commitRows.map(({ row }) => row.itemId));
    const doneItems = selectedRows.map(({ item: { itemId, externalId, title, image } }) => ({
      itemId,
      externalId,
      title,
      image,
      collectionId: null,
    }));
    showSaved({
      ownership: { kind: "none" },
      orderTitle: null,
      wishlist: false,
      lists: [],
      answer: { committed: doneItems, orderId: null, wishlistAdded: 0, listIds: [] },
    });
  };

  const reportIssues = (next: readonly CommitIssue[]) => {
    setIssues(next);
    const [first] = next;
    if (first === undefined) return;
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[id="${first.fieldId}"]`)?.focus();
    });
  };

  const setForm = (next: DestinationForm) => {
    setIssues([]);
    setFormState(next);
  };

  const addFromSearch = ({
    itemId,
    title,
  }: {
    readonly itemId: string;
    readonly title: string;
  }) => {
    dispatch({ type: "add", itemIds: [itemId] });
    setAnnouncement(`Added ${title}`);
  };

  return {
    email,
    emailVerified,
    currency,
    dateFormat,
    sending,

    rows,
    picks: intake.rows,
    awaitingPicks: search.from === "mfc" && !intake.answered && !hasItems,
    hasItems,
    pending,
    items,
    lookup,
    itemsReadError,
    retryItems,
    orderReadError,
    retryOrder,
    releasesReadError,
    retryReleases,

    resolvedForm,
    setForm,

    selectedRows,
    commitRows,
    countedRows,
    rowCount,
    selectedCount,
    releaseOf,
    newOrderTitle,
    issues,
    announcement,
    handleAnnounce: setAnnouncement,

    select,
    selectAll,
    edit,
    bulkEdit,
    handleRemove,
    handleRetryPick: intake.retry,
    handleDiscardPick,

    waiting: waiting.length,
    stopped: intake.stopped,
    failedPicks,
    unverifiedPick,
    mfc: search.mfc,

    searchProps: {
      initialQuery: search.q ?? "",
      draftItemIds,
      open: searchOpen,
      triggerRef: searchTrigger,
      onOpenChange: setSearchOpen,
      onAdd: addFromSearch,
    },
    commitProps: {
      userId: session.user.id,
      rows: commitRows,
      selectedCount,
      destination,
      emailVerified,
      loading: pending,
      onIssues: reportIssues,
      onCommitted: committed,
      onDone: done,
    },
  };
}

export type AddController = ReturnType<typeof useAddController>;

function lookupOf(loading: boolean, failed: boolean): ItemsLookup {
  if (loading) return "loading";
  return failed ? "failed" : "found";
}

function orderTitleOf(destination: Destination, newOrderTitle: string): string | null {
  const { ownership } = destination;
  if (ownership?.kind !== "order") return null;
  return ownership.order.kind === "new"
    ? ownership.order.fields.title?.trim() || newOrderTitle
    : (ownership.order.order?.title ?? null);
}
