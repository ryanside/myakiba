import { describe, expect, spyOn, test } from "bun:test";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { orderFiltersSchema } from "@myakiba/contracts/orders/schema";
import OrdersDataGrid from "@/components/orders/orders-data-grid";
import { toast } from "@/components/ui/toast";
import { renderAppRoute, stubFetch } from "../../../test/app-route";
import { order } from "../../../test/order";
import { answerOrders } from "../../../test/orders-list";

const FILTERED_LIST = "/orders?order=asc";

const pages = [
  { path: "/orders", component: OrdersDataGrid, validateSearch: orderFiltersSchema },
] as const;

async function renderOrdersGrid(queryClient: QueryClient) {
  await renderAppRoute(FILTERED_LIST, pages, queryClient);
  await screen.findByRole("button", { name: "$10.00" });
}

const surfaces = [
  {
    name: "fees",
    submitLabel: "Save",
    edit: async () => {
      fireEvent.click(screen.getByRole("button", { name: "$10.00" }));
      fireEvent.change(await screen.findByLabelText("Shipping"), { target: { value: "2.50" } });
    },
    settled: async () => {
      await screen.findByRole("button", { name: "$10.00" });
    },
  },
  {
    name: "dialog",
    submitLabel: "Update",
    edit: async () => {
      fireEvent.click(screen.getByRole("button", { name: "Edit order" }));
      fireEvent.change(await screen.findByLabelText("Title"), {
        target: { value: "Edited order" },
      });
    },
    settled: async () => {
      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Edit order", hidden: true }).hasAttribute("disabled"),
        ).toBe(false),
      );
    },
  },
] as const;

type Surface = (typeof surfaces)[number];

async function saveAndReadToasts(surface: Surface, respondToEdit: () => Promise<Response>) {
  stubFetch((request) =>
    request.method === "PUT" ? respondToEdit() : answerOrders(new URL(request.url), [order]),
  );
  const added = spyOn(toast, "add");
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  try {
    await renderOrdersGrid(queryClient);
    await surface.edit();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: surface.submitLabel }));
    });
    await waitFor(() => expect(added.mock.calls.length).toBeGreaterThan(0));
    await surface.settled();
    return added.mock.calls.map(([options]) => options);
  } finally {
    added.mockRestore();
    cleanup();
    queryClient.clear();
  }
}

describe.each(surfaces)("a failed order edit from $name", (surface) => {
  test("shows the server's message when the order no longer exists", async () => {
    const toasts = await saveAndReadToasts(
      surface,
      async () => new Response("Order not found", { status: 404 }),
    );

    expect(toasts).toEqual([
      { type: "error", title: "Failed to update order", description: "Order not found" },
    ]);
  });

  test("says the server did not answer when the server answers 503", async () => {
    const toasts = await saveAndReadToasts(
      surface,
      async () => new Response("Internal failure", { status: 503 }),
    );

    expect(toasts).toEqual([
      { type: "error", title: "Failed to update order", description: "The server didn't answer." },
    ]);
  });

  test("says the server did not answer when the server cannot be reached", async () => {
    const toasts = await saveAndReadToasts(surface, async () => {
      throw new TypeError("Failed to fetch");
    });

    expect(toasts).toEqual([
      { type: "error", title: "Failed to update order", description: "The server didn't answer." },
    ]);
  });
});

describe("the edit order sheet on the filtered list", () => {
  for (const status of [404, 503]) {
    test(`keeps the draft after a ${status} response`, async () => {
      const response = Promise.withResolvers<Response>();
      let requested = false;
      stubFetch((request) => {
        if (request.method === "PUT") {
          requested = true;
          return response.promise;
        }
        return answerOrders(new URL(request.url), [order]);
      });
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      try {
        await renderOrdersGrid(queryClient);
        fireEvent.click(screen.getByRole("button", { name: "Edit order" }));
        fireEvent.change(await screen.findByLabelText("Title"), {
          target: { value: "My unsaved order title" },
        });
        fireEvent.click(screen.getByRole("button", { name: "Update" }));
        await waitFor(() => expect(requested).toBe(true));
        await act(async () => {
          response.resolve(new Response("Order could not be saved", { status }));
        });
        expect(screen.getByRole("dialog", { name: "Edit Order" })).toBeTruthy();
        expect(screen.getByLabelText<HTMLInputElement>("Title").value).toBe(
          "My unsaved order title",
        );
        await waitFor(() =>
          expect(screen.getByRole("button", { name: "Update" }).hasAttribute("aria-busy")).toBe(
            false,
          ),
        );
      } finally {
        response.resolve(new Response("Order could not be saved", { status }));
        cleanup();
        queryClient.clear();
      }
    });
  }
});
