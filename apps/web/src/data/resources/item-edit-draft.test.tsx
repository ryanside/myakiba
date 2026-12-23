import { afterEach, describe, expect, mock, test } from "bun:test";
import { useMemo } from "react";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react/pure";
import { QueryClient } from "@tanstack/react-query";
import { searchSchema as ordersSearchSchema } from "@myakiba/contracts/orders/schema";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import type { CollectionPage } from "@myakiba/contracts/collection/types";
import { renderAppRoute, stubFetch } from "../../../test/app-route";
import { collectionItem } from "../../../test/collection-item";
import { order } from "../../../test/order";
import { answerOrders } from "../../../test/orders-list";

const realForm = await import("@tanstack/react-form");
const { useForm: useRealForm } = realForm;
await mock.module("@tanstack/react-form", () => ({
  ...realForm,
  useForm: (...args: Parameters<typeof useRealForm>) => {
    const form = useRealForm(...args);
    return useMemo(() => {
      const handleSubmit = form.handleSubmit;
      form.handleSubmit = (submitMeta?: Parameters<typeof handleSubmit>[0]) => {
        const submission = handleSubmit(submitMeta);
        // The pre-fix sheet drops this rejection, and Bun would fail that run outside the test.
        submission.catch(() => {});
        return submission;
      };
      return form;
    }, [form]);
  },
}));
const { default: OrdersDataGrid } = await import("@/components/orders/orders-data-grid");
const { CollectionDataGrid } = await import("@/components/collection/collection-data-grid");

let bodyDone = Promise.resolve();

afterEach(async () => {
  await bodyDone;
  cleanup();
});

const item = collectionItem({
  id: "ci-alpha",
  orderId: order.orderId,
  itemId: "it-alpha",
  itemTitle: "Alpha Figure",
  status: "Ordered",
  price: 1000,
  shop: "AmiAmi",
  createdAt: order.createdAt,
  updatedAt: order.updatedAt,
});
const collectionPage: CollectionPage = {
  items: [item],
  totalCount: 1,
  totalValue: 1000,
  paidItemCount: 1,
  totalItemsThisMonth: 0,
};

const pages = [
  { path: "/orders", component: OrdersDataGrid, validateSearch: ordersSearchSchema },
  { path: "/collection", component: CollectionDataGrid, validateSearch: collectionSearchSchema },
] as const;

async function renderGrid(surface: "orders" | "collection", queryClient: QueryClient) {
  await renderAppRoute(`/${surface}?order=asc`, pages, queryClient);
  if (surface === "orders") {
    fireEvent.click(await screen.findByRole("button", { name: "Expand row" }));
  }
  await screen.findByRole("button", { name: "Edit item" });
}

describe.each(["orders", "collection"] as const)(
  "the edit item sheet on filtered %s",
  (surface) => {
    test("keeps the typed draft after a failed save and updates pending controls", async () => {
      const done = Promise.withResolvers<undefined>();
      bodyDone = done.promise;
      const response = Promise.withResolvers<Response>();
      let requested = false;
      stubFetch((request) => {
        if (request.method === "PUT") {
          requested = true;
          return response.promise;
        }
        const url = new URL(request.url);
        return ["/api/orders/ids", "/api/orders/rows"].includes(url.pathname)
          ? answerOrders(url, [order])
          : Response.json(collectionPage);
      });
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      try {
        await renderGrid(surface, queryClient);
        fireEvent.click(screen.getByRole("button", { name: "Edit item" }));
        fireEvent.change(await screen.findByLabelText("Count"), { target: { value: "3" } });
        fireEvent.click(screen.getByRole("button", { name: "Update" }));
        await waitFor(() => expect(requested).toBe(true));
        // Orders shows the edit at once. A filtered Collection waits for the server.
        expect(
          screen.getByRole("button", { name: "Edit item", hidden: true }).hasAttribute("disabled"),
        ).toBe(surface === "collection");
        await act(async () => {
          response.resolve(new Response("Item could not be saved", { status: 503 }));
        });
        await waitFor(() =>
          expect(
            screen
              .getByRole("button", { name: "Edit item", hidden: true })
              .hasAttribute("disabled"),
          ).toBe(false),
        );
        expect(screen.getByRole("dialog", { name: "Edit Item" })).toBeTruthy();
        expect(screen.getByLabelText<HTMLInputElement>("Count").value).toBe("3");
        await waitFor(() =>
          expect(screen.getByRole("button", { name: "Update" }).hasAttribute("aria-busy")).toBe(
            false,
          ),
        );
      } finally {
        response.resolve(new Response("Item could not be saved", { status: 503 }));
        cleanup();
        queryClient.clear();
        done.resolve();
      }
    });
  },
);
