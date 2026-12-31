import { expect, test } from "bun:test";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
  dollars,
  fakeServer,
  FILTERED_LIST,
  openPage,
  openTable,
  settle,
  startOrderEdits,
  statusOf,
  testEdits,
  WHOLE_LIST,
} from "../../test/order-edits";

startOrderEdits();

testEdits("whole");

test.each([
  ["succeeds", 2000],
  ["fails", 1000],
] as const)(
  "a list filtered while a fee saves shows the right fee before the new list answers, when the save %s",
  async (outcome, cents) => {
    const { saves, reads } = fakeServer();
    const table = await openTable(WHOLE_LIST);
    await table.loaded();
    table.setFee(2000);
    await settle();

    const newList = Promise.withResolvers<null>();
    reads.held = newList.promise;
    await table.goTo(FILTERED_LIST);
    await settle();
    await act(async () => saves[0]?.answer(statusOf(outcome)));
    await settle();
    expect(table.fee()).toBe(dollars(cents));
    expect(table.container.textContent).toContain(dollars(5000 + cents));
    fireEvent.click(within(table.container).getByRole("button", { name: "Edit order" }));
    const shipping = await screen.findByLabelText<HTMLInputElement>("Shipping");
    expect(shipping.value).toBe(dollars(cents));

    await act(async () => newList.resolve(null));
    await settle();
    expect(table.shown).toEqual(
      outcome === "succeeds" ? ["$10.00", "$20.00"] : ["$10.00", "$20.00", "$10.00"],
    );
  },
);

test("the Total's popover and the Edit Order sheet open on the fee being saved, and can set it back", async () => {
  const { saves } = fakeServer();
  const table = await openTable(FILTERED_LIST);
  await table.loaded();
  table.setFee(2000);

  fireEvent.click(within(table.container).getByRole("button", { name: "$70.00" }));
  const shipping = await screen.findByLabelText<HTMLInputElement>("Shipping");
  expect(shipping.value).toBe("$20.00");
  fireEvent.change(shipping, { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("Taxes"), { target: { value: "5" } });
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
  expect(table.container.textContent).toContain("$65.00");

  fireEvent.click(within(table.container).getByRole("button", { name: "Edit order" }));
  const taxes = await screen.findByLabelText<HTMLInputElement>("Taxes");
  expect(taxes.value).toBe("$5.00");
  expect(screen.getByLabelText<HTMLInputElement>("Shipping").value).toBe("$10.00");

  await act(async () => saves[0]?.answer(200));
  await waitFor(() => expect(saves).toHaveLength(2));
  await act(async () => saves[1]?.answer(200));
  await settle();
  expect(saves.map(({ sent }) => sent)).toEqual([
    { shippingFee: 2000 },
    { shippingFee: 1000, taxes: 500 },
  ]);
  expect(table.container.textContent).toContain("$65.00");
});

test("a Paid click shows everywhere at once, and a second click undoes it", async () => {
  const { saved, saves } = fakeServer();
  const table = await openTable(FILTERED_LIST);
  const page = await openPage();
  await table.loaded();
  await page.loaded();
  const inTable = within(table.container).getByRole("checkbox", { name: "Alpha paid" });
  const onPage = within(page.container).getByRole("checkbox", { name: "Paid" });
  const expectPaid = (paid: boolean) => {
    for (const box of [inTable, onPage]) {
      expect(box.getAttribute("aria-checked")).toBe(String(paid));
    }
  };

  fireEvent.click(inTable);
  expectPaid(true);
  fireEvent.click(onPage);
  expectPaid(false);
  await waitFor(() => expect(saves).toHaveLength(1));
  await act(async () => saves[0]?.answer(200));
  await waitFor(() => expect(saves).toHaveLength(2));
  expectPaid(false);
  await act(async () => saves[1]?.answer(200));
  await settle();
  expectPaid(false);
  expect(saves.map(({ sent }) => sent)).toEqual([{ paid: true }, { paid: false }]);
  expect(saved.paid).toBe(false);
});
