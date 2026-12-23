import { afterEach, expect, spyOn, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Result } from "better-result";
import { defineCommand, useResourceMutation } from "@/data/client";
import type { Saving } from "@/data/client";
import { ApiServerError } from "@/lib/errors/api-server-error";
import { Toaster, toast } from "@/components/ui/toast";
import { PopoverMultiInputCell } from "./popover-multi-input-cell";

const command = defineCommand({
  invalidates: ["orders"],
  persist: async (_values: Record<string, number>) =>
    Result.err(
      new ApiServerError({
        status: 500,
        body: "Couldn't save the fees",
        message: "Couldn't save the fees",
      }),
    ),
  failureToast: () => ({ title: "Couldn't save the fees" }),
});

function FeesCell() {
  const { run } = useResourceMutation(command);
  return (
    <PopoverMultiInputCell
      inputs={[{ title: "Shipping", type: "currency", value: 1000, name: "shippingFee" }]}
      totalAmount={5000}
      currency="USD"
      locale="en-US"
      onSubmit={run}
    />
  );
}

afterEach(cleanup);

test("a failed fees edit shows one command toast and restores the saved total", async () => {
  const added = spyOn(toast, "add");
  try {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Toaster>
          <FeesCell />
        </Toaster>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "$50.00" }));
    fireEvent.change(await screen.findByLabelText("Shipping"), { target: { value: "20.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "$50.00" })).toBeTruthy());
    expect(added).toHaveBeenCalledTimes(1);
    expect(added.mock.calls[0]?.[0]).toMatchObject({
      type: "error",
      title: "Couldn't save the fees",
    });
  } finally {
    added.mockRestore();
  }
});

test("a fee too large to save keeps the popover open, marked invalid", async () => {
  const writes: Record<string, number>[] = [];
  render(
    <PopoverMultiInputCell
      inputs={[{ title: "Shipping", type: "currency", value: 1000, name: "shippingFee" }]}
      totalAmount={5000}
      currency="USD"
      locale="en-US"
      onSubmit={async (values) => {
        writes.push(values);
        return Result.ok();
      }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "$50.00" }));
  fireEvent.change(await screen.findByLabelText("Shipping"), {
    target: { value: "90071992547409.92" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  expect(await screen.findByText("Enter an amount like 1,234.50")).toBeTruthy();
  expect(screen.getByLabelText("Shipping").getAttribute("aria-invalid")).toBe("true");
  expect(writes).toEqual([]);
});

test("sends only the fees changed since it opened, and its total follows a later fee edit", async () => {
  const writes: Record<string, number>[] = [];
  const cell = (shippingFee: number, taxes: number) => (
    <PopoverMultiInputCell
      inputs={[
        { title: "Shipping", type: "currency", value: shippingFee, name: "shippingFee" },
        { title: "Taxes", type: "currency", value: taxes, name: "taxes" },
      ]}
      totalAmount={5000 + shippingFee + taxes}
      currency="USD"
      locale="en-US"
      onSubmit={async (values) => {
        writes.push(values);
        rerender(cell(2000, 300));
        return Result.ok();
      }}
    />
  );
  const { rerender } = render(cell(1000, 0));
  fireEvent.click(screen.getByRole("button", { name: "$60.00" }));
  fireEvent.change(await screen.findByLabelText("Shipping"), { target: { value: "20.00" } });
  rerender(cell(1000, 300));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(writes).toEqual([{ shippingFee: 2000 }]));
  expect(await screen.findByRole("button", { name: "$73.00" })).toBeTruthy();
  rerender(cell(2000, 500));
  expect(screen.getByRole("button", { name: "$75.00" })).toBeTruthy();
});

test("opens on the fees still waiting to save, and keeps each until its own save settles", async () => {
  const saved = { shippingFee: 1000, taxes: 0 };
  const held: { readonly values: Record<string, number>; readonly settle: () => void }[] = [];
  const onSubmit = (values: Record<string, number>): Saving =>
    new Promise((resolve) => {
      held.push({
        values,
        settle: () => {
          Object.assign(saved, values);
          rerender(cell());
          resolve(Result.ok());
        },
      });
    });
  const cell = () => (
    <PopoverMultiInputCell
      inputs={[
        { title: "Shipping", type: "currency", value: saved.shippingFee, name: "shippingFee" },
        { title: "Taxes", type: "currency", value: saved.taxes, name: "taxes" },
      ]}
      totalAmount={5000 + saved.shippingFee + saved.taxes}
      currency="USD"
      locale="en-US"
      onSubmit={onSubmit}
    />
  );
  const setFee = async (total: string, fee: string, amount: string) => {
    fireEvent.click(await screen.findByRole("button", { name: total }));
    const input = await screen.findByLabelText<HTMLInputElement>(fee);
    const opened = input.value;
    fireEvent.change(input, { target: { value: amount } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByLabelText(fee)).toBeNull());
    return opened;
  };
  const { rerender } = render(cell());

  expect(await setFee("$60.00", "Shipping", "20.00")).toBe("$10.00");
  expect(await setFee("$70.00", "Shipping", "10.00")).toBe("$20.00");
  await setFee("$60.00", "Taxes", "5.00");
  expect(held.map(({ values }) => values)).toEqual([
    { shippingFee: 2000 },
    { shippingFee: 1000 },
    { taxes: 500 },
  ]);
  for (const { settle } of held) {
    expect(await screen.findByRole("button", { name: "$65.00" })).toBeTruthy();
    await act(async () => settle());
  }
  expect(await screen.findByRole("button", { name: "$65.00" })).toBeTruthy();
});
