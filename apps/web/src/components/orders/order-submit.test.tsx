import { afterEach, describe, expect, mock, test } from "bun:test";
import { orders } from "@/data/resources/orders";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react/pure";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import type { CollectionItemFormValues } from "@myakiba/contracts/collection/types";
import type { OrderDraft } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import { Result } from "better-result";
import { useResourceMutation } from "@/data/client";
import type { Saving } from "@/data/client";
import { ApiNotFound } from "@/lib/errors/api-not-found";
import { WriteFailed } from "@/lib/errors/write-failed";
import { pickDay } from "../../../test/pick-day";

type Answered = Awaited<Saving>;

const realSearch = await import("@/queries/search");
const target = { id: "od-target", title: "Target Order", images: [] };
await mock.module("@/queries/search", () => ({
  ...realSearch,
  searchOrders: async ({ title }: { readonly title: string }) =>
    Result.ok({ orderIdsAndTitles: target.title.includes(title) ? [target] : [] }),
}));

const mergeDraft: OrderDraft = {
  shop: "AmiAmi",
  status: "Shipped",
  paid: true,
  orderDate: "2026-01-05",
  releaseDate: { start: "2026-04-01", precision: "day" },
  paymentDate: "2026-01-20",
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "EMS",
  shippingFee: 2000,
  taxes: 300,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "Box 1",
};
type DraftAnswer = Awaited<ReturnType<(typeof realOrders)["getMergeDraft"]>>;
let answerDraft = async (_orderIds: readonly string[]): Promise<DraftAnswer> =>
  Result.ok(mergeDraft);
const realOrders = await import("@/queries/orders");
const itemsDraft: OrderDraft = {
  shop: "AmiAmi",
  status: "Shipped",
  paid: true,
  orderDate: "2026-01-05",
  releaseDate: null,
  paymentDate: "2026-01-20",
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "EMS",
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
};
const edited = Result.ok("Order updated successfully" as const);
let answerEdit = async (): ReturnType<(typeof realOrders)["editOrder"]> => edited;
let answerItemsDraft = async (_collectionIds: readonly string[]): Promise<DraftAnswer> =>
  Result.ok(itemsDraft);
await mock.module("@/queries/orders", () => ({
  ...realOrders,
  editOrder: () => answerEdit(),
  getMergeDraft: (orderIds: readonly string[]) => answerDraft(orderIds),
  getNewOrderDraft: (collectionIds: readonly string[]) => answerItemsDraft(collectionIds),
}));

const { editOrderCommand } = await import("@/data/resources/orders");
const { OrderForm } = await import("./order-form");
const { default: UnifiedItemMoveForm } = await import("./unified-item-move-form");
const { default: CollectionItemForm } = await import("../collection/collection-item-form");

const settle = () =>
  act(
    () =>
      new Promise((resolve) => {
        setTimeout(resolve, 50);
      }),
  );

type HeldWrite = {
  readonly send: (...args: unknown[]) => Saving;
  readonly calls: () => number;
  readonly finish: () => Promise<void>;
  readonly fail: () => Promise<void>;
};

function heldWrite(): HeldWrite {
  const pending: { resolve: (saved: Answered) => void }[] = [];
  const answer = async (respond: (write: (typeof pending)[number]) => void) => {
    const [write] = pending;
    if (!write) throw new Error("no write reached the server");
    respond(write);
    await settle();
  };
  return {
    send: () =>
      new Promise<Answered>((resolve) => {
        pending.push({ resolve });
      }),
    calls: () => pending.length,
    finish: () => answer((write) => write.resolve(Result.ok())),
    fail: () =>
      answer((write) => {
        const cause = new Error("write rejected by server");
        write.resolve(Result.err(new WriteFailed({ cause, message: cause.message })));
      }),
  };
}

// A submit path that drops its await turns a failed write into an unhandled rejection. bun
// fails the test on it and starts teardown while the test body is still running. Cleanup waits
// for the body to signal that it finished, so the body never asserts against an unmounted form.
let bodyDone: Promise<void> = Promise.resolve();
const BODY_FALLBACK_MS = 4000;

function untilBodyDone<Args extends readonly unknown[]>(body: (...args: Args) => Promise<void>) {
  return async (...args: Args) => {
    let signalDone = () => {};
    bodyDone = new Promise((resolve) => {
      signalDone = resolve;
    });
    try {
      await body(...args);
    } finally {
      signalDone();
    }
  };
}

afterEach(async () => {
  await Promise.race([
    bodyDone,
    new Promise((resolve) => {
      setTimeout(resolve, BODY_FALLBACK_MS);
    }),
  ]);
  cleanup();
});

const order: Order = {
  orderId: "od-alpha",
  title: "Alpha Order",
  shop: "AmiAmi",
  releaseDate: null,
  shippingMethod: "n/a",
  orderDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  status: "Ordered",
  paid: false,
  total: 0,
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
  itemCount: 2,
  images: [],
  createdAt: "2026-06-01T00:00:00.000Z",
  updatedAt: "2026-06-01T00:00:00.000Z",
};
const ids = new Set(["a", "b"]);

type SubmitPath = {
  readonly name: string;
  readonly render: (write: HeldWrite, clearSelections: () => void) => ReactElement;
  readonly submit: (user: ReturnType<typeof userEvent.setup>) => Promise<void>;
  readonly clearsSelection: boolean;
  readonly checksWidths: boolean;
};

const trigger = <button type="button">Open</button>;

const SUBMIT_PATHS: SubmitPath[] = [
  {
    name: "edit-order sheet",
    checksWidths: true,
    render: (write) => (
      <OrderForm
        dateFormat="MM/DD/YYYY"
        type="edit-order"
        renderTrigger={trigger}
        orderData={order}
        callbackFn={write.send}
        currency="USD"
      />
    ),
    submit: async (user) => {
      await user.type(screen.getByLabelText("Title"), " renamed");
      await user.click(screen.getByRole("button", { name: "Update" }));
    },
    clearsSelection: false,
  },
  {
    name: "merge dialog",
    checksWidths: false,
    render: (write, clearSelections) => (
      <OrderForm
        dateFormat="MM/DD/YYYY"
        type="merge"
        renderTrigger={trigger}
        orderIds={ids}
        callbackFn={write.send}
        clearSelections={clearSelections}
        currency="USD"
      />
    ),
    submit: async (user) => {
      await user.click(await screen.findByRole("button", { name: "Merge" }));
    },
    clearsSelection: true,
  },
  {
    name: "move to an existing order",
    checksWidths: false,
    render: (write, clearSelections) => (
      <UnifiedItemMoveForm
        renderTrigger={trigger}
        selectedItems={{ collectionIds: ids, orderIds: new Set(["od-alpha"]) }}
        onMoveToExisting={(...args) => write.send(...args)}
        onMoveToNew={async () => Result.ok()}
        clearSelections={clearSelections}
        currency="USD"
      />
    ),
    submit: async (user) => {
      await user.click(screen.getByRole("combobox"));
      await user.type(screen.getByPlaceholderText("Search orders by title..."), "Target");
      await user.click(await screen.findByText("Target Order"));
      await user.click(screen.getByRole("button", { name: "Move Items" }));
    },
    clearsSelection: true,
  },
  {
    name: "move to a new order",
    checksWidths: false,
    render: (write, clearSelections) => (
      <UnifiedItemMoveForm
        renderTrigger={trigger}
        selectedItems={{ collectionIds: ids, orderIds: new Set(["od-alpha"]) }}
        onMoveToExisting={async () => Result.ok()}
        onMoveToNew={(...args) => write.send(...args)}
        clearSelections={clearSelections}
        currency="USD"
      />
    ),
    submit: async (user) => {
      await user.click(screen.getByRole("radio", { name: "New Order" }));
      await user.click(await screen.findByRole("button", { name: "Move to New Order" }));
    },
    clearsSelection: true,
  },
];

const collectionItem: CollectionItemFormValues = {
  id: "ci-alpha",
  orderId: "od-alpha",
  itemId: "it-alpha",
  itemExternalId: null,
  itemTitle: "Alpha Figure",
  itemImage: null,
  status: "Ordered",
  count: 1,
  score: "0",
  price: 0,
  shop: "AmiAmi",
  condition: "New",
  orderDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "n/a",
  tags: [],
  notes: "",
  releaseId: null,
  releaseDate: null,
  releasePrice: null,
  releaseType: null,
  releaseCurrency: null,
  releaseBarcode: null,
};

const FOOTER_PATHS: Pick<SubmitPath, "name" | "render" | "checksWidths">[] = [
  ...SUBMIT_PATHS,
  {
    name: "collection item sheet",
    checksWidths: true,
    render: (write) => (
      <CollectionItemForm
        renderTrigger={trigger}
        itemData={collectionItem}
        callbackFn={write.send}
        currency="USD"
      />
    ),
  },
];

async function openAndSubmit(path: SubmitPath) {
  const write = heldWrite();
  const clearSelections = mock(() => {});
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      {path.render(write, clearSelections)}
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Open" }));
  await path.submit(user);
  await waitFor(() => expect(write.calls()).toBe(1));
  return { write, clearSelections };
}

const formIsOpen = () => screen.queryByRole("dialog") !== null;

describe.each(SUBMIT_PATHS)("$name submit", (path) => {
  test(
    "stays open while the write is pending and closes after it succeeds",
    untilBodyDone(async () => {
      const { write, clearSelections } = await openAndSubmit(path);
      await settle();

      expect({ open: formIsOpen(), cleared: clearSelections.mock.calls.length }).toEqual({
        open: true,
        cleared: 0,
      });

      await write.finish();
      await waitFor(() => expect(formIsOpen()).toBe(false));
      expect(clearSelections.mock.calls.length).toBe(path.clearsSelection ? 1 : 0);
    }),
  );

  test(
    "stays open with the selection kept and no unhandled rejection after the write fails",
    untilBodyDone(async () => {
      const { write, clearSelections } = await openAndSubmit(path);

      await write.fail();

      expect({ open: formIsOpen(), cleared: clearSelections.mock.calls.length }).toEqual({
        open: true,
        cleared: 0,
      });
    }),
  );
});

describe.each(FOOTER_PATHS)("$name footer", (path) => {
  test("has no nested button and Cancel closes the form", async () => {
    const queryClient = new QueryClient();
    try {
      render(
        <QueryClientProvider client={queryClient}>
          {path.render(heldWrite(), () => {})}
        </QueryClientProvider>,
      );
      fireEvent.click(screen.getByRole("button", { name: "Open" }));
      if (path.name === "move to a new order") {
        fireEvent.click(screen.getByRole("radio", { name: "New Order" }));
      }
      const cancel = await screen.findByRole("button", { name: "Cancel" });
      const dialog = screen.getByRole("dialog");
      expect(dialog.querySelectorAll('[data-slot$="footer"] button button').length).toBe(0);
      fireEvent.click(cancel);
      await waitFor(() => expect(formIsOpen()).toBe(false));
    } finally {
      cleanup();
      queryClient.clear();
    }
  });
});

describe.each(FOOTER_PATHS.filter((path) => path.checksWidths))("$name footer widths", (path) => {
  test("keeps Cancel content-sized and lets Update fill the remaining width", () => {
    const queryClient = new QueryClient();
    try {
      render(
        <QueryClientProvider client={queryClient}>
          {path.render(heldWrite(), () => {})}
        </QueryClientProvider>,
      );
      fireEvent.click(screen.getByRole("button", { name: "Open" }));
      const cancel = screen.getByRole("button", { name: "Cancel" });
      const update = screen.getByRole("button", { name: "Update" });
      expect(cancel.classList.contains("w-full")).toBe(false);
      expect(cancel.classList.contains("flex-1")).toBe(false);
      expect(update.classList.contains("w-full")).toBe(true);
      expect(update.classList.contains("flex-1")).toBe(true);
      expect(
        screen.getByRole("dialog").querySelectorAll('[data-slot="sheet-footer"] button').length,
      ).toBe(2);
    } finally {
      cleanup();
      queryClient.clear();
    }
  });
});

describe("the edit-order sheet", () => {
  async function editAndSave(edit: (user: ReturnType<typeof userEvent.setup>) => Promise<void>) {
    const send = mock(async (..._args: unknown[]): Saving => Result.ok());
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <OrderForm
          dateFormat="MM/DD/YYYY"
          type="edit-order"
          renderTrigger={trigger}
          orderData={order}
          callbackFn={send}
          currency="USD"
        />
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Open" }));
    await edit(user);
    await user.click(screen.getByRole("button", { name: "Update" }));
    await waitFor(() => expect(send.mock.calls.length).toBe(1));
    queryClient.clear();
    return send.mock.calls[0];
  }

  test(
    "a title change copies nothing to the items, and no Cascade to Items choice is offered",
    untilBodyDone(async () => {
      const call = await editAndSave(async (user) => {
        expect(screen.queryByText("Options")).toBeNull();
        await user.type(screen.getByLabelText("Title"), " renamed");
      });
      expect(call?.[1]).toEqual([]);
    }),
  );

  test(
    "a Paid change copies nothing to the items, since Paid is the Order's alone",
    untilBodyDone(async () => {
      const call = await editAndSave(async (user) => {
        await user.click(screen.getByRole("checkbox", { name: "Paid" }));
      });
      expect(call?.[1]).toEqual([]);
    }),
  );

  test(
    "lists the items' releases in the user's date format",
    untilBodyDone(async () => {
      const queryClient = new QueryClient();
      queryClient.setQueryData(orders.itemReleases.key("od-alpha"), [
        { releaseDate: { start: "2026-06-07", precision: "day" }, itemImage: null },
      ]);
      render(
        <QueryClientProvider client={queryClient}>
          <OrderForm
            type="edit-order"
            renderTrigger={trigger}
            orderData={order}
            callbackFn={async () => Result.ok()}
            currency="USD"
            dateFormat="DD/MM/YYYY"
          />
        </QueryClientProvider>,
      );
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "Open" }));
      await user.click(screen.getByRole("button", { name: "Release" }));
      await user.click(await screen.findByRole("combobox", { name: "From item release" }));

      expect(await screen.findByRole("option", { name: "07/06/2026" })).toBeTruthy();
      queryClient.clear();
    }),
  );

  const alsoUpdateItems = "Also update matching items in this order";
  const changeShop = async (user: ReturnType<typeof userEvent.setup>) => {
    const shop = screen.getByRole("combobox", { name: "Shop" });
    await user.clear(shop);
    await user.type(shop, "HLJ");
  };

  test(
    "starts with the matching-items box ticked, and a Shop change copies it to the items that held the old Shop",
    untilBodyDone(async () => {
      const call = await editAndSave(async (user) => {
        expect(
          screen.getByRole("checkbox", { name: alsoUpdateItems }).getAttribute("aria-checked"),
        ).toBe("true");
        await changeShop(user);
      });
      expect(call).toEqual([
        expect.objectContaining({ orderId: "od-alpha", shop: "HLJ" }),
        ["shop"],
      ]);
    }),
  );

  test(
    "with the matching-items box unticked, the edit writes the Order and copies nothing to its items",
    untilBodyDone(async () => {
      const call = await editAndSave(async (user) => {
        await user.click(screen.getByRole("checkbox", { name: alsoUpdateItems }));
        await changeShop(user);
      });
      expect(call).toEqual([expect.objectContaining({ orderId: "od-alpha", shop: "HLJ" }), []]);
    }),
  );

  test(
    "closes and saves nothing when nothing changed",
    untilBodyDone(async () => {
      const send = mock(async (..._args: unknown[]): Saving => Result.ok());
      const queryClient = new QueryClient();
      const releaseDate = { start: "2026-04-01", precision: "day" } as const;
      const sheet = (orderData: Order) => (
        <QueryClientProvider client={queryClient}>
          <OrderForm
            dateFormat="MM/DD/YYYY"
            type="edit-order"
            renderTrigger={trigger}
            orderData={orderData}
            callbackFn={send}
            currency="USD"
          />
        </QueryClientProvider>
      );
      const { rerender } = render(sheet({ ...order, releaseDate }));
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "Open" }));
      rerender(sheet({ ...order, releaseDate: { ...releaseDate }, shop: "HLJ" }));
      await user.click(screen.getByRole("button", { name: "Update" }));

      await waitFor(() => expect(formIsOpen()).toBe(false));
      expect(send.mock.calls).toEqual([]);
      queryClient.clear();
    }),
  );

  test("offers the matching-items box only on an Order that has items", () => {
    const offered = (itemCount: number) => {
      const queryClient = new QueryClient();
      try {
        render(
          <QueryClientProvider client={queryClient}>
            <OrderForm
              dateFormat="MM/DD/YYYY"
              type="edit-order"
              renderTrigger={trigger}
              orderData={{ ...order, itemCount }}
              callbackFn={async () => Result.ok()}
              currency="USD"
            />
          </QueryClientProvider>,
        );
        fireEvent.click(screen.getByRole("button", { name: "Open" }));
        return screen.queryByRole("checkbox", { name: alsoUpdateItems }) !== null;
      } finally {
        cleanup();
        queryClient.clear();
      }
    };
    expect({ withItems: offered(2), withoutItems: offered(0) }).toEqual({
      withItems: true,
      withoutItems: false,
    });
  });
});

describe("the merge dialog", () => {
  function openMerge(send: (...args: unknown[]) => Saving) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <OrderForm
          dateFormat="MM/DD/YYYY"
          type="merge"
          renderTrigger={trigger}
          orderIds={ids}
          callbackFn={send}
          clearSelections={() => {}}
          currency="USD"
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    return queryClient;
  }

  test(
    "opens on the values derived from the source Orders and sends them unchanged",
    untilBodyDone(async () => {
      const send = mock(async (..._args: unknown[]): Saving => Result.ok());
      const queryClient = openMerge(send);
      const merge = await screen.findByRole("button", { name: "Merge" });

      expect({
        shop: (screen.getByLabelText("Shop") as HTMLInputElement).value,
        shipping: (screen.getByLabelText("Shipping") as HTMLInputElement).value,
        options: screen.queryByText("Options") === null,
      }).toEqual({ shop: "AmiAmi", shipping: "$20.00", options: true });

      await userEvent.setup().click(merge);
      await waitFor(() => expect(send.mock.calls.length).toBe(1));
      expect(send.mock.calls[0]).toEqual([{ ...mergeDraft, title: "New Merged Order" }, ids]);
      queryClient.clear();
    }),
  );

  test(
    "holds the merge on Notes while the merged Orders' notes pass the limit, until they are shortened",
    untilBodyDone(async () => {
      const previous = answerDraft;
      const longNotes = `${"a".repeat(6000)}\n\n${"b".repeat(6000)}`;
      answerDraft = async () => Result.ok({ ...mergeDraft, notes: longNotes });
      try {
        const send = mock(async (..._args: unknown[]): Saving => Result.ok());
        const queryClient = openMerge(send);
        const merge = await screen.findByRole("button", { name: "Merge" });
        const notes = screen.getByPlaceholderText("Add any notes...") as HTMLTextAreaElement;

        expect({
          notes: notes.value.length,
          alert:
            screen.queryByText(
              "The merged Orders' notes together pass the 10,000-character limit. Shorten them to merge.",
            ) !== null,
          disabled: merge.hasAttribute("disabled"),
        }).toEqual({ notes: longNotes.length, alert: true, disabled: true });

        fireEvent.change(notes, { target: { value: "Box 1 and Box 2" } });
        await waitFor(() => expect(merge.hasAttribute("disabled")).toBe(false));
        expect(screen.queryByRole("alert") === null).toBe(true);
        await userEvent.setup().click(merge);
        await waitFor(() => expect(send.mock.calls.length).toBe(1));
        expect(send.mock.calls[0]).toEqual([
          { ...mergeDraft, notes: "Box 1 and Box 2", title: "New Merged Order" },
          ids,
        ]);
        queryClient.clear();
      } finally {
        answerDraft = previous;
      }
    }),
  );

  test(
    "says why it cannot open when the source Orders do not load",
    untilBodyDone(async () => {
      const previous = answerDraft;
      answerDraft = async () =>
        Result.err(
          new ApiNotFound({
            body: "One or more orders not found",
            message: "One or more orders not found",
          }),
        );
      try {
        const queryClient = openMerge(mock(async (): Saving => Result.ok()));
        await waitFor(() =>
          expect(screen.queryByText("One or more orders not found") !== null).toBe(true),
        );
        expect(screen.queryByRole("button", { name: "Merge" }) === null).toBe(true);
        queryClient.clear();
      } finally {
        answerDraft = previous;
      }
    }),
  );
});

test.each([
  ["another search", "zzz"],
  ["a cleared search", "{Backspace}"],
])("the picker keeps showing the chosen Order after %s", async (_case, typed) => {
  const queryClient = new QueryClient();
  const moves: string[] = [];
  render(
    <QueryClientProvider client={queryClient}>
      <UnifiedItemMoveForm
        renderTrigger={trigger}
        selectedItems={{ collectionIds: ids, orderIds: new Set(["od-alpha"]) }}
        onMoveToExisting={async (orderId) => {
          moves.push(orderId);
          return Result.ok();
        }}
        onMoveToNew={async () => Result.ok()}
        currency="USD"
      />
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  const picker = () => screen.getByRole("combobox", { expanded: false });
  await user.click(screen.getByRole("button", { name: "Open" }));
  await user.click(picker());
  await user.type(screen.getByPlaceholderText("Search orders by title..."), "Target");
  await user.click(await screen.findByRole("option", { name: "Target Order" }));
  expect(picker().textContent).toBe("Target Order");

  await user.click(picker());
  const search = screen.getByPlaceholderText<HTMLInputElement>("Search orders by title...");
  search.select();
  await user.keyboard(typed);
  await waitFor(() =>
    expect(screen.queryByRole("option", { name: "Target Order" }) === null).toBe(true),
  );
  await user.keyboard("{Escape}");
  await waitFor(() => expect(picker().textContent).toBe("Target Order"));

  await user.click(screen.getByRole("button", { name: "Move Items" }));
  await waitFor(() => expect(moves).toEqual(["od-target"]));
  cleanup();
  queryClient.clear();
});

test("moving items to a new order offers no Cascade to Items choice", () => {
  const queryClient = new QueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <UnifiedItemMoveForm
        renderTrigger={trigger}
        selectedItems={{ collectionIds: ids, orderIds: new Set(["od-alpha"]) }}
        onMoveToExisting={async () => Result.ok()}
        onMoveToNew={async () => Result.ok()}
        currency="USD"
      />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Open" }));
  fireEvent.click(screen.getByRole("radio", { name: "New Order" }));
  expect(screen.queryByText("Options") === null).toBe(true);
  cleanup();
  queryClient.clear();
});

describe("the merge dialog's Notes", () => {
  const notesLimit =
    "The merged Orders' notes together pass the 10,000-character limit. Shorten them to merge.";

  function openWithNotes(notes: string) {
    answerDraft = async () => Result.ok({ ...mergeDraft, notes });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <OrderForm
          dateFormat="MM/DD/YYYY"
          type="merge"
          renderTrigger={trigger}
          orderIds={ids}
          callbackFn={mock(async (): Saving => Result.ok())}
          clearSelections={() => {}}
          currency="USD"
        />
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    return queryClient;
  }
  const mergeDisabled = () =>
    screen.getByRole("button", { name: "Merge" }).hasAttribute("disabled");

  test(
    "keeps Merge held and says why after the Notes section is collapsed",
    untilBodyDone(async () => {
      const previous = answerDraft;
      try {
        const queryClient = openWithNotes(`${"a".repeat(6000)}\n\n${"b".repeat(6000)}`);
        await screen.findByRole("button", { name: "Merge" });
        fireEvent.click(screen.getByRole("button", { name: "Notes" }));
        await waitFor(() => expect(screen.queryByPlaceholderText("Add any notes...")).toBeNull());
        await settle();

        expect({
          disabled: mergeDisabled(),
          reason: screen.queryByText(notesLimit) !== null,
        }).toEqual({ disabled: true, reason: true });
        queryClient.clear();
      } finally {
        answerDraft = previous;
      }
    }),
  );

  test(
    "keeps Merge held and its reason tied to it after a blur on another field and a collapse",
    untilBodyDone(async () => {
      const previous = answerDraft;
      try {
        const queryClient = openWithNotes(`${"a".repeat(6000)}\n\n${"b".repeat(6000)}`);
        await screen.findByRole("button", { name: "Merge" });
        const title = screen.getByLabelText("Title");
        fireEvent.focus(title);
        fireEvent.blur(title);
        fireEvent.click(screen.getByRole("button", { name: "Notes" }));
        await waitFor(() => expect(screen.queryByPlaceholderText("Add any notes...")).toBeNull());
        await settle();

        const merge = screen.getByRole("button", { name: "Merge" });
        const describedBy = merge.getAttribute("aria-describedby") ?? "";
        expect({
          disabled: merge.hasAttribute("disabled"),
          reason: screen.queryByText(notesLimit) !== null,
          describedByReason: document.querySelector(`[id="${describedBy}"]`)?.textContent ?? null,
        }).toEqual({ disabled: true, reason: true, describedByReason: notesLimit });
        queryClient.clear();
      } finally {
        answerDraft = previous;
      }
    }),
  );

  test(
    "takes a paste past 1,000 characters, as the server does",
    untilBodyDone(async () => {
      const previous = answerDraft;
      try {
        const queryClient = openWithNotes("n".repeat(1500));
        await screen.findByRole("button", { name: "Merge" });
        const user = userEvent.setup();
        await user.click(screen.getByRole("button", { name: "Notes" }));
        const notes = screen.getByPlaceholderText("Add any notes...") as HTMLTextAreaElement;
        await user.click(notes);
        await user.paste("p".repeat(600));

        expect(notes.value.length).toBe(2100);
        queryClient.clear();
      } finally {
        answerDraft = previous;
      }
    }),
  );
});

describe("the merge dialog reads its Orders fresh on every open", () => {
  const otherIds = new Set(["c", "d"]);

  function renderMerge(send: (...args: unknown[]) => Saving) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = (orderIds: ReadonlySet<string>) => (
      <QueryClientProvider client={queryClient}>
        <OrderForm
          dateFormat="MM/DD/YYYY"
          type="merge"
          renderTrigger={trigger}
          orderIds={orderIds}
          callbackFn={send}
          clearSelections={() => {}}
          currency="USD"
        />
      </QueryClientProvider>
    );
    const rendered = render(view(ids));
    return {
      queryClient,
      open: () => fireEvent.click(screen.getByRole("button", { name: "Open" })),
      cancel: async () => {
        fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
        await waitFor(() => expect(formIsOpen()).toBe(false));
      },
      select: (orderIds: ReadonlySet<string>) => rendered.rerender(view(orderIds)),
    };
  }
  const shippingShown = () => (screen.getByLabelText("Shipping") as HTMLInputElement).value;
  const mergeShown = () => screen.queryByRole("button", { name: "Merge" }) !== null;

  test(
    "waits for the new draft after a source Order changed, then shows its fees",
    untilBodyDone(async () => {
      const previous = answerDraft;
      try {
        const merge = renderMerge(mock(async (): Saving => Result.ok()));
        merge.open();
        await screen.findByRole("button", { name: "Merge" });
        await merge.cancel();

        let release = () => {};
        const changed = new Promise<void>((resolve) => {
          release = resolve;
        });
        answerDraft = async () => {
          await changed;
          return Result.ok({ ...mergeDraft, shippingFee: 2500 });
        };
        merge.open();
        await settle();
        expect({
          merge: mergeShown(),
          loading: screen.queryByRole("status", { name: "Loading" }) !== null,
        }).toEqual({ merge: false, loading: true });

        await act(async () => release());
        await screen.findByRole("button", { name: "Merge" });
        expect(shippingShown()).toBe("$25.00");
        merge.queryClient.clear();
      } finally {
        answerDraft = previous;
      }
    }),
  );

  test(
    "shows the error and no Merge when the reopened draft fails, though an earlier one loaded",
    untilBodyDone(async () => {
      const previous = answerDraft;
      try {
        const merge = renderMerge(mock(async (): Saving => Result.ok()));
        merge.open();
        await screen.findByRole("button", { name: "Merge" });
        await merge.cancel();

        answerDraft = async () =>
          Result.err(
            new ApiNotFound({
              body: "One or more orders not found",
              message: "One or more orders not found",
            }),
          );
        merge.open();
        await waitFor(() =>
          expect(screen.queryByText("One or more orders not found") !== null).toBe(true),
        );
        expect(mergeShown()).toBe(false);
        merge.queryClient.clear();
      } finally {
        answerDraft = previous;
      }
    }),
  );

  test(
    "a reopen while the first read is still pending waits for its own read",
    untilBodyDone(async () => {
      const previous = answerDraft;
      const answers: ((fee: number) => void)[] = [];
      answerDraft = () =>
        new Promise<DraftAnswer>((resolve) => {
          answers.push((fee) => resolve(Result.ok({ ...mergeDraft, shippingFee: fee })));
        });
      try {
        const merge = renderMerge(mock(async (): Saving => Result.ok()));
        merge.open();
        await waitFor(() => expect(answers.length).toBe(1));
        fireEvent.click(screen.getByRole("button", { name: "Close" }));
        await waitFor(() => expect(formIsOpen()).toBe(false));
        merge.open();
        await settle();
        const reads = answers.length;

        await act(async () => answers[0]?.(2000));
        await settle();
        const mergeAfterOldAnswer = mergeShown();
        await act(async () => answers[1]?.(2500));
        await screen.findByRole("button", { name: "Merge" });

        expect({ reads, mergeAfterOldAnswer, shipping: shippingShown() }).toEqual({
          reads: 2,
          mergeAfterOldAnswer: false,
          shipping: "$25.00",
        });
        merge.queryClient.clear();
      } finally {
        answerDraft = previous;
      }
    }),
  );

  test(
    "a reopen in the same tick as the close reads the Orders again",
    untilBodyDone(async () => {
      const previous = answerDraft;
      let reads = 0;
      answerDraft = async () => {
        reads++;
        return Result.ok({ ...mergeDraft, shippingFee: reads === 1 ? 2000 : 2500 });
      };
      try {
        const merge = renderMerge(mock(async (): Saving => Result.ok()));
        merge.open();
        await screen.findByRole("button", { name: "Merge" });
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        merge.open();
        await waitFor(() => expect(reads).toBe(2));
        await waitFor(() => expect(shippingShown()).toBe("$25.00"));
        merge.queryClient.clear();
      } finally {
        answerDraft = previous;
      }
    }),
  );

  test(
    "sends the values and ids of the Orders selected now when the selection changes while open",
    untilBodyDone(async () => {
      const previous = answerDraft;
      answerDraft = async (orderIds) =>
        Result.ok(orderIds.includes("c") ? { ...mergeDraft, shop: "HLJ" } : mergeDraft);
      try {
        const send = mock(async (..._args: unknown[]): Saving => Result.ok());
        const merge = renderMerge(send);
        merge.select(otherIds);
        merge.open();
        await screen.findByRole("button", { name: "Merge" });
        await merge.cancel();

        merge.select(ids);
        merge.open();
        await screen.findByRole("button", { name: "Merge" });
        fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Combined" } });
        merge.select(otherIds);
        await waitFor(() =>
          expect((screen.getByLabelText("Shop") as HTMLInputElement).value).toBe("HLJ"),
        );

        await userEvent.setup().click(await screen.findByRole("button", { name: "Merge" }));
        await waitFor(() => expect(send.mock.calls.length).toBe(1));
        const [values, sentIds] = send.mock.calls[0] ?? [];
        expect({
          shop: (values as { shop: string }).shop,
          ids: [...(sentIds as Set<string>)],
        }).toEqual({
          shop: "HLJ",
          ids: ["c", "d"],
        });
        merge.queryClient.clear();
      } finally {
        answerDraft = previous;
      }
    }),
  );
});

describe("moving items to a New Order", () => {
  function renderMove(send: (...args: unknown[]) => Saving) {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <UnifiedItemMoveForm
          renderTrigger={trigger}
          selectedItems={{ collectionIds: ids, orderIds: new Set(["od-alpha"]) }}
          onMoveToExisting={async () => Result.ok()}
          onMoveToNew={send}
          currency="USD"
        />
      </QueryClientProvider>,
    );
    return {
      queryClient,
      openNew: () => {
        fireEvent.click(screen.getByRole("button", { name: "Open" }));
        fireEvent.click(screen.getByRole("radio", { name: "New Order" }));
      },
    };
  }
  const shown = () => ({
    shop: (screen.getByLabelText("Shop") as HTMLInputElement).value,
    status: (screen.getByRole("dialog").textContent ?? "").includes("Shipped"),
    paid: screen.getByRole("checkbox", { name: "Paid" }).getAttribute("aria-checked"),
  });

  test(
    "opens on the values read for the selected items and sends them unchanged",
    untilBodyDone(async () => {
      const send = mock(async (..._args: unknown[]): Saving => Result.ok());
      const move = renderMove(send);
      move.openNew();
      const submit = await screen.findByRole("button", { name: "Move to New Order" });

      expect(shown()).toEqual({ shop: "AmiAmi", status: true, paid: "true" });
      await userEvent.setup().click(submit);
      await waitFor(() => expect(send.mock.calls.length).toBe(1));
      expect(send.mock.calls[0]).toEqual([{ ...itemsDraft, title: "New Order" }, ids]);
      move.queryClient.clear();
    }),
  );

  test(
    "says why it cannot open when the items do not load, with no way to submit",
    untilBodyDone(async () => {
      const previous = answerItemsDraft;
      answerItemsDraft = async () =>
        Result.err(
          new ApiNotFound({ body: "Order items not found", message: "Order items not found" }),
        );
      try {
        const move = renderMove(mock(async (): Saving => Result.ok()));
        move.openNew();
        await waitFor(() =>
          expect(screen.queryByText("Order items not found") !== null).toBe(true),
        );
        expect(screen.queryByRole("button", { name: "Move to New Order" }) === null).toBe(true);
        move.queryClient.clear();
      } finally {
        answerItemsDraft = previous;
      }
    }),
  );

  test(
    "takes 10,000 characters of Notes and saves them",
    untilBodyDone(async () => {
      const send = mock(async (..._args: unknown[]): Saving => Result.ok());
      const move = renderMove(send);
      move.openNew();
      const submit = await screen.findByRole("button", { name: "Move to New Order" });
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: "Notes" }));
      await user.click(screen.getByPlaceholderText("Add any notes..."));
      await user.paste("n".repeat(10_000));
      await user.click(submit);

      await waitFor(() => expect(send.mock.calls.length).toBe(1));
      const [values] = send.mock.calls[0] ?? [];
      expect((values as { notes: string }).notes.length).toBe(10_000);
      move.queryClient.clear();
    }),
  );

  test(
    "reads the items again on every opening",
    untilBodyDone(async () => {
      const previous = answerItemsDraft;
      let reads = 0;
      answerItemsDraft = async () => {
        reads++;
        return Result.ok({ ...itemsDraft, shop: reads === 1 ? "AmiAmi" : "HLJ" });
      };
      try {
        const move = renderMove(mock(async (): Saving => Result.ok()));
        move.openNew();
        await screen.findByRole("button", { name: "Move to New Order" });
        fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
        await waitFor(() => expect(formIsOpen()).toBe(false));
        move.openNew();
        await screen.findByRole("button", { name: "Move to New Order" });

        expect({ reads, shop: shown().shop }).toEqual({ reads: 2, shop: "HLJ" });
        move.queryClient.clear();
      } finally {
        answerItemsDraft = previous;
      }
    }),
  );
});

describe("every field of an Order form", () => {
  const march = "2026-03-01";
  const opened: OrderDraft = {
    ...itemsDraft,
    status: "Ordered",
    paid: false,
    releaseDate: { start: "2026-04-01", precision: "month" },
    orderDate: march,
    paymentDate: march,
    shippingDate: march,
    collectionDate: march,
  };
  const filled = {
    title: "Spring haul",
    shop: "HLJ",
    status: "Shipped",
    paid: true,
    orderDate: "2026-03-05",
    paymentDate: "2026-03-06",
    shippingDate: "2026-03-07",
    collectionDate: "2026-03-08",
    shippingMethod: "SAL",
    shippingFee: 101,
    taxes: 202,
    duties: 303,
    tariffs: 404,
    miscFees: 505,
    notes: "Two boxes",
  };
  const releaseDate = { start: "2026-04-09", precision: "day" };

  test.each([
    {
      name: "Edit Order",
      form: (send: HeldWrite["send"]) => (
        <OrderForm
          dateFormat="MM/DD/YYYY"
          type="edit-order"
          renderTrigger={trigger}
          orderData={{ ...order, ...opened }}
          callbackFn={send}
          currency="USD"
        />
      ),
      save: "Update",
      sent: { orderId: "od-alpha", ...filled, releaseDate },
    },
    {
      name: "Merge Orders",
      form: (send: HeldWrite["send"]) => (
        <OrderForm
          dateFormat="MM/DD/YYYY"
          type="merge"
          renderTrigger={trigger}
          orderIds={ids}
          callbackFn={send}
          clearSelections={() => {}}
          currency="USD"
        />
      ),
      save: "Merge",
      sent: { ...filled, releaseDate },
    },
    {
      name: "Move to New Order",
      form: (send: HeldWrite["send"]) => (
        <UnifiedItemMoveForm
          renderTrigger={trigger}
          selectedItems={{ collectionIds: ids, orderIds: new Set(["od-alpha"]) }}
          onMoveToExisting={async () => Result.ok()}
          onMoveToNew={send}
          currency="USD"
        />
      ),
      save: "Move to New Order",
      sent: { ...filled, releaseDate: opened.releaseDate },
    },
  ])("$name saves each field as it was picked or typed", async ({ form, save, sent }) => {
    const previous = { answerDraft, answerItemsDraft };
    answerDraft = async () => Result.ok(opened);
    answerItemsDraft = async () => Result.ok(opened);
    const queryClient = new QueryClient();
    try {
      const send = mock(async (..._args: unknown[]): Saving => Result.ok());
      render(<QueryClientProvider client={queryClient}>{form(send)}</QueryClientProvider>);
      const user = userEvent.setup({ delay: null });
      await user.click(screen.getByRole("button", { name: "Open" }));
      const newOrder = screen.queryByRole("radio", { name: "New Order" });
      if (newOrder) await user.click(newOrder);
      const submit = await screen.findByRole("button", { name: save });

      const retype = async (label: string, text: string) => {
        const field = screen.getByLabelText(label);
        await user.clear(field);
        await user.type(field, text);
      };
      await retype("Title", "Spring haul");
      await retype("Shop", "HLJ");
      await retype("Shipping", "1.01");
      await retype("Taxes", "2.02");
      await retype("Duties", "3.03");
      await retype("Tariffs", "4.04");
      await retype("Miscellaneous", "5.05");
      await user.click(screen.getByRole("checkbox", { name: "Paid" }));
      await user.click(screen.getByRole("combobox", { name: "Status" }));
      await user.click(await screen.findByRole("option", { name: "Shipped" }));
      await user.click(screen.getByRole("combobox", { name: "Shipping Method" }));
      await user.click(await screen.findByRole("option", { name: "SAL" }));
      const release = screen.queryByLabelText("Release");
      if (release) await pickDay(user, release, "April 9th, 2026");
      await pickDay(user, screen.getByLabelText("Order Date"), "March 5th, 2026");
      await pickDay(user, screen.getByLabelText("Payment Date"), "March 6th, 2026");
      await pickDay(user, screen.getByLabelText("Shipping Date"), "March 7th, 2026");
      await pickDay(user, screen.getByLabelText("Collection Date"), "March 8th, 2026");
      await user.click(screen.getByRole("button", { name: "Notes" }));
      await user.type(screen.getByPlaceholderText("Add any notes..."), "Two boxes");

      await user.click(submit);
      await waitFor(() => expect(send.mock.calls.length).toBe(1));
      expect(send.mock.calls[0]?.[0]).toEqual(sent);
    } finally {
      ({ answerDraft, answerItemsDraft } = previous);
      cleanup();
      queryClient.clear();
    }
  });
});

describe("a dialog that reads its draft from the server", () => {
  function EditShop() {
    const { run } = useResourceMutation(editOrderCommand);
    return (
      <button
        type="button"
        onClick={async () => {
          await run({
            values: { orderId: "od-alpha", shop: "HLJ" },
            cascadeOptions: ["shop"],
          });
        }}
      >
        Edit Shop
      </button>
    );
  }

  const DRAFT_DIALOGS = [
    { path: "merge dialog", submit: "Merge" },
    { path: "move to a new order", submit: "Move to New Order" },
  ];

  test.each(DRAFT_DIALOGS)(
    "waits for the edits already made: $path",
    async ({ path: name, submit }) => {
      const path = SUBMIT_PATHS.find((each) => each.name === name);
      if (!path) throw new Error(`no submit path is named ${name}`);
      const previous = { answerDraft, answerItemsDraft, answerEdit };
      const edits: (() => void)[] = [];
      let shop = "AmiAmi";
      const reads: string[] = [];
      const read = async () => {
        reads.push(shop);
        return Result.ok({ ...mergeDraft, shop });
      };
      answerDraft = read;
      answerItemsDraft = read;
      answerEdit = () =>
        new Promise((resolve) => {
          edits.push(() => {
            shop = "HLJ";
            resolve(edited);
          });
        });
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      try {
        render(
          <QueryClientProvider client={queryClient}>
            <EditShop />
            {path.render(heldWrite(), () => {})}
          </QueryClientProvider>,
        );
        const editShop = screen.getByRole("button", { name: "Edit Shop" });
        fireEvent.click(editShop);
        fireEvent.click(editShop);
        fireEvent.click(screen.getByRole("button", { name: "Open" }));
        const newOrder = screen.queryByRole("radio", { name: "New Order" });
        if (newOrder) fireEvent.click(newOrder);
        for (const count of [1, 2]) {
          await waitFor(() => expect(edits).toHaveLength(count));
          await settle();
          expect(reads).toEqual([]);
          expect(screen.queryByRole("button", { name: submit })).toBeNull();
          edits[count - 1]?.();
        }

        await screen.findByRole("button", { name: submit });
        expect(reads).toEqual(["HLJ"]);
      } finally {
        ({ answerDraft, answerItemsDraft, answerEdit } = previous);
        cleanup();
        queryClient.clear();
      }
    },
  );
});

describe("what the Move Items dialog says before it can send", () => {
  async function openDialog() {
    const sent: string[] = [];
    const send = async (): Saving => {
      sent.push("move");
      return Result.ok();
    };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <UnifiedItemMoveForm
          renderTrigger={trigger}
          selectedItems={{ collectionIds: ids, orderIds: new Set(["od-alpha"]) }}
          onMoveToExisting={send}
          onMoveToNew={send}
          currency="USD"
        />
      </QueryClientProvider>,
    );
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole("button", { name: "Open" }));
    return { user, sent };
  }

  test(
    "a move with no Order chosen asks for one",
    untilBodyDone(async () => {
      const { user, sent } = await openDialog();
      await user.click(screen.getByRole("button", { name: "Move Items" }));

      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe("Choose an Order");
      expect(sent).toEqual([]);
    }),
  );

  test(
    "a New Order with its Title cleared says it needs one",
    untilBodyDone(async () => {
      const { user, sent } = await openDialog();
      await user.click(screen.getByRole("radio", { name: "New Order" }));
      await user.clear(await screen.findByLabelText("Title"));

      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe("Title is required");
      expect(sent).toEqual([]);
    }),
  );

  test(
    "a New Order with a Title of only spaces says it needs one",
    untilBodyDone(async () => {
      const { user, sent } = await openDialog();
      await user.click(screen.getByRole("radio", { name: "New Order" }));
      const title = await screen.findByLabelText("Title");
      await user.clear(title);
      await user.type(title, "   {Enter}");

      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe("Title is required");
      expect(sent).toEqual([]);
    }),
  );
});

test.each([
  ["edit-order sheet", ["Status", "Shipping Method"]],
  ["merge dialog", ["Status", "Shipping Method"]],
  ["move to an existing order", ["Select Order:"]],
  ["move to a new order", ["Status", "Shipping Method"]],
  ["collection item sheet", ["Status", "Condition", "Release Date", "Shipping Method"]],
] as const)(
  "every menu in the %s is named by its label, and a click on the label opens it",
  untilBodyDone(async (name: string, labels: readonly string[]) => {
    const path = FOOTER_PATHS.find((candidate) => candidate.name === name);
    render(
      <QueryClientProvider client={new QueryClient()}>
        {path?.render(heldWrite(), () => {})}
      </QueryClientProvider>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Open" }));
    if (name === "move to a new order") {
      await user.click(screen.getByRole("radio", { name: "New Order" }));
    }

    if (name.startsWith("move to")) {
      expect(screen.getByRole("radiogroup", { name: "Destination" })).toBeTruthy();
    }
    for (const label of labels) {
      const menu = await screen.findByRole("combobox", { name: label });
      await user.click(screen.getByText(label, { selector: "label" }));
      expect(menu.getAttribute("aria-expanded")).toBe("true");
      await user.keyboard("{Escape}");
    }
  }),
);

describe("an Order form's Title", () => {
  test.each(["", "   "])(
    "saved as %j does not stop another field from saving",
    untilBodyDone(async (title: string) => {
      const send = mock(async (..._args: unknown[]): Saving => Result.ok());
      render(
        <QueryClientProvider client={new QueryClient()}>
          <OrderForm
            type="edit-order"
            renderTrigger={trigger}
            orderData={{ ...order, title }}
            callbackFn={send}
            currency="USD"
            dateFormat="MM/DD/YYYY"
          />
        </QueryClientProvider>,
      );
      const user = userEvent.setup({ delay: null });
      await user.click(screen.getByRole("button", { name: "Open" }));
      await user.click(screen.getByRole("checkbox", { name: "Paid" }));
      await user.click(screen.getByRole("button", { name: "Update" }));

      await waitFor(() => expect(formIsOpen()).toBe(false));
      expect(send.mock.calls.map(([change]) => change)).toEqual([
        { orderId: order.orderId, paid: true },
      ]);
    }),
  );

  test.each([
    ["edit-order sheet", "Update"],
    ["merge dialog", "Merge"],
  ])(
    "changed to only spaces is refused in the %s",
    untilBodyDone(async (name: string, submit: string) => {
      const write = heldWrite();
      render(
        <QueryClientProvider
          client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
        >
          {SUBMIT_PATHS.find((path) => path.name === name)?.render(write, () => {})}
        </QueryClientProvider>,
      );
      const user = userEvent.setup({ delay: null });
      await user.click(screen.getByRole("button", { name: "Open" }));
      const title = await screen.findByLabelText("Title");
      await user.clear(title);
      await user.type(title, "   ");
      await user.click(screen.getByRole("button", { name: submit }));

      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe("Title is required");
      expect(write.calls()).toBe(0);
    }),
  );
});
