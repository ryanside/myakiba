import { MAX_ADD_ROWS } from "@myakiba/contracts/add/constants";
import { CONDITIONS, SHIPPING_METHODS } from "@myakiba/contracts/shared/constants";
import { getRouteApi } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import * as z from "zod";
import { accountSlot } from "@/lib/account-storage";
import type { AddSearch } from "@/lib/add-search";
import { destinationFormSchema, keepTypedTitle, presetDestination } from "./commit-input";
import type { DestinationForm } from "./commit-input";

const dateOverride = z.iso.date().nullable().optional();

const rowOverridesSchema = z.object({
  /** The text the user typed, in the user's currency. Blank means the release price default. */
  price: z.string().optional(),
  count: z.number().int().min(1).max(999).optional(),
  condition: z.enum(CONDITIONS).optional(),
  score: z.number().min(0).max(10).optional(),
  shop: z.string().optional(),
  orderDate: dateOverride,
  paymentDate: dateOverride,
  shippingDate: dateOverride,
  /** A row's date wins over the shared date, and null clears the shared date for that row. */
  collectionDate: dateOverride,
  shippingMethod: z.enum(SHIPPING_METHODS).optional(),
  /** The release this row saves with. Unset means the Item's latest release. */
  releaseId: z.string().optional(),
  tags: z.array(z.string()).optional(),
  notes: z.string().optional(),
});

export type RowOverrides = z.infer<typeof rowOverridesSchema>;

const draftRowSchema = z.object({
  itemId: z.string(),
  overrides: rowOverridesSchema,
  selected: z.boolean(),
});

export type DraftRow = z.infer<typeof draftRowSchema>;

const storedDraft = accountSlot("add-draft", z.array(draftRowSchema).max(MAX_ADD_ROWS).readonly());
const storedWaiting = accountSlot("add-waiting", z.array(z.string()).readonly());
const storedForm = accountSlot("add-form", destinationFormSchema);
const appRouteApi = getRouteApi("/(app)");

type DraftState = {
  readonly rows: readonly DraftRow[];
  readonly waiting: readonly string[];
};

function settle(rows: readonly DraftRow[], queue: readonly string[]): DraftState {
  const room = MAX_ADD_ROWS - rows.length;
  const entering = queue
    .slice(0, room)
    .map((itemId): DraftRow => ({ itemId, overrides: {}, selected: true }));
  return { rows: [...entering, ...rows], waiting: queue.slice(room) };
}

export type DraftAction =
  | { readonly type: "add"; readonly itemIds: readonly string[] }
  | { readonly type: "remove"; readonly itemIds: readonly string[] }
  | { readonly type: "select"; readonly itemId: string; readonly selected: boolean }
  | { readonly type: "select-all"; readonly selected: boolean }
  | { readonly type: "edit"; readonly itemId: string; readonly overrides: RowOverrides };

export function draftReducer(state: DraftState, action: DraftAction): DraftState {
  switch (action.type) {
    case "add": {
      const known = new Set([...state.rows.map((row) => row.itemId), ...state.waiting]);
      const incoming = [...new Set(action.itemIds)].filter((itemId) => !known.has(itemId));
      return settle(state.rows, [...state.waiting, ...incoming]);
    }
    case "remove": {
      const removed = new Set(action.itemIds);
      return settle(
        state.rows.filter((row) => !removed.has(row.itemId)),
        state.waiting.filter((itemId) => !removed.has(itemId)),
      );
    }
    case "select":
      return {
        ...state,
        rows: state.rows.map((row) =>
          row.itemId === action.itemId ? { ...row, selected: action.selected } : row,
        ),
      };
    case "select-all":
      return {
        ...state,
        rows: state.rows.map((row) => ({ ...row, selected: action.selected })),
      };
    case "edit":
      return {
        ...state,
        rows: state.rows.map((row) =>
          row.itemId === action.itemId
            ? { ...row, overrides: { ...row.overrides, ...action.overrides } }
            : row,
        ),
      };
  }
}

type AddDraft = DraftState & {
  readonly userId: string;
  /** Null right after a commit, when the page shows what its link presets. */
  readonly form: DestinationForm | null;
};

/** What a link to the Add page brings with it. */
type Arrival = {
  readonly item: string | undefined;
  readonly to: AddSearch["to"];
  /** False on a reload or a return to the page, which must show the form as it was left. */
  readonly arriving: boolean;
};

const NO_DRAFT: AddDraft = { userId: "", rows: [], waiting: [], form: null };

/**
 * The draft of the account that last opened the Add page. It lives outside the page, so a commit
 * that answers after the user left and came back clears the page that is open now.
 */
let live = NO_DRAFT;
const openPages = new Set<(draft: AddDraft) => void>();

/** Shows the draft now, in case it changed since the page's first render, and after each change. */
function showDraftOn(page: (draft: AddDraft) => void) {
  openPages.add(page);
  page(live);
  return () => {
    openPages.delete(page);
  };
}

function storedDraftOf(userId: string): AddDraft {
  const form = storedForm.read(userId);
  return {
    userId,
    rows: storedDraft.read(userId) ?? [],
    waiting: storedWaiting.read(userId) ?? [],
    form: form && keepTypedTitle(form),
  };
}

function writeRows({ userId, rows, waiting }: AddDraft) {
  storedDraft.write(userId, rows);
  storedWaiting.write(userId, waiting);
}

/** A row the user unselected before following a link to its Item is selected again. */
function withLinkedItem(state: DraftState, itemId: string): DraftState {
  const added = draftReducer(state, { type: "add", itemIds: [itemId] });
  return draftReducer(added, { type: "select", itemId, selected: true });
}

/** Opening twice, as React may, changes nothing more than opening once. */
function openDraft(userId: string, { item, to, arriving }: Arrival): AddDraft {
  const stored = storedDraftOf(userId);
  const { rows, waiting } = item === undefined ? stored : withLinkedItem(stored, item);
  live = {
    ...stored,
    rows,
    waiting,
    form: stored.form && !arriving ? stored.form : presetDestination(to, stored.form ?? undefined),
  };
  writeRows(live);
  return live;
}

function changeDraft(userId: string, edit: (draft: AddDraft) => Partial<AddDraft>) {
  // Another account's draft took this one's place, so a late commit of this one leaves it alone.
  if (live.userId !== userId) return;
  // With no page open the tab's storage is the draft, and a sign-out may have emptied it.
  const draft = openPages.size === 0 ? storedDraftOf(userId) : live;
  live = { ...draft, ...edit(draft) };
  writeRows(live);
  if (live.form === null) storedForm.clear();
  for (const show of openPages) show(live);
}

/**
 * The signed-in account's Add rows, the Items waiting for one, and the destination with its
 * fields. They live in `sessionStorage`, so a reload keeps them and closing the tab drops them, and
 * another account in the tab starts empty. A link's Item is a row from the first render, or waits
 * when the page is full, and its `to` applies on top of the kept form.
 */
export function useAddDraft(arrival: Arrival) {
  const userId = appRouteApi.useRouteContext().session.user.id;
  const [draft, setDraft] = useState(() => openDraft(userId, arrival));
  useEffect(() => showDraftOn(setDraft), []);
  return {
    rows: draft.rows,
    waiting: draft.waiting,
    form: draft.form ?? presetDestination(arrival.to),
    /** The form to keep, or null right after a commit. */
    ownForm: draft.form,
    dispatch: (action: DraftAction) => changeDraft(userId, (now) => draftReducer(now, action)),
    setForm: (form: DestinationForm) => changeDraft(userId, () => ({ form })),
    /** Drops what a commit saved, from whichever page is open, or from storage when none is. */
    clearCommitted: (itemIds: readonly string[]) =>
      changeDraft(userId, (now) => ({
        ...draftReducer(now, { type: "remove", itemIds }),
        form: null,
      })),
  } as const;
}

/** Keeps the page's form in the tab. A page with nothing to add keeps none. */
export function useKeptForm(userId: string, form: DestinationForm | null, keep: boolean) {
  useEffect(() => {
    if (keep && form !== null) storedForm.write(userId, form);
    else storedForm.clear();
  }, [userId, form, keep]);
}
