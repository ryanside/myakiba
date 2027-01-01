import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { toast } from "@/components/ui/toast";

const navigations: { readonly to: string }[] = [];
const router = {
  history: { canGoBack: () => false, back: () => {} },
  latestLocation: { href: "/", pathname: "/orders/od-alpha", state: {} },
  subscribe: () => () => {},
};
const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  useParams: () => ({ id: "od-alpha" }),
  useNavigate: () => async (to: { readonly to: string }) => {
    navigations.push(to);
  },
  useRouter: () => router,
  useLocation: () => "/orders/od-alpha",
  getRouteApi: () => ({
    useRouteContext: () => ({ session: { user: { currency: "USD", dateFormat: "MM/DD/YYYY" } } }),
  }),
  Link: ({ children }: { readonly children: ReactNode }) => <a href="#back">{children}</a>,
}));

const { Route } = await import("@/routes/(app)/orders_.$id");
const { createQueryClient } = await import("@/data/client");
const OrderPage = Route.options.component as () => ReactNode;

const realFetch = globalThis.fetch;
let deleteRequests = 0;
let orderGone = false;

afterEach(() => {
  globalThis.fetch = realFetch;
  navigations.length = 0;
  deleteRequests = 0;
  orderGone = false;
});

const ORDER = {
  orderId: "od-alpha",
  title: "Alpha Order",
  shop: "AmiAmi",
  orderDate: "2026-10-01",
  releaseDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "n/a",
  status: "Ordered",
  paid: true,
  total: 0,
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
  images: [],
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
  itemCount: 0,
};

const IN_TRASH = { batchId: "batch-1", count: 1, trashed: 1, title: "Alpha Order" };

function serveOrderPage(deleteAnswer: () => Response, goneOnceDeleted: boolean) {
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "DELETE") {
        deleteRequests += 1;
        const answer = deleteAnswer();
        orderGone = goneOnceDeleted && answer.ok;
        return answer;
      }
      if (url.includes("/lists/targets/options")) {
        if (orderGone) return new Response("Selection not found", { status: 404 });
        return Response.json({ lists: [] });
      }
      if (url.includes("/item-releases")) return Response.json([]);
      if (url.includes("/items")) return Response.json({ ids: [], head: [], totalCount: 0 });
      if (orderGone) return new Response("Order not found", { status: 404 });
      return Response.json(ORDER);
    },
    { preconnect: realFetch.preconnect },
  );
}

async function deleteFromPage(
  deleteAnswer: () => Response,
  {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    }),
    goneOnceDeleted = false,
  }: { readonly queryClient?: QueryClient; readonly goneOnceDeleted?: boolean } = {},
) {
  serveOrderPage(deleteAnswer, goneOnceDeleted);
  render(
    <QueryClientProvider client={queryClient}>
      <OrderPage />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: "Alpha Order" });
  expect(screen.queryByRole("button", { name: "More order actions" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Delete order" }));
  await waitFor(() => expect(deleteRequests).toBe(1));
  expect(screen.queryByRole("dialog")).toBeNull();
}

test("a delete the server refuses says so and stays on the Order's page for another try", async () => {
  const added = spyOn(toast, "add");
  await deleteFromPage(() => new Response("Failed to delete orders", { status: 500 }));

  await waitFor(() =>
    expect(added).toHaveBeenCalledWith({
      type: "error",
      title: "Failed to delete order",
      description: "The server didn't answer.",
    }),
  );
  added.mockRestore();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Delete order" })).toMatchObject({ disabled: false }),
  );
  expect(navigations).toEqual([]);
});

test("one click deletes the Order, leaves its page and says it is in Trash", async () => {
  const added = spyOn(toast, "add");
  await deleteFromPage(() => Response.json(IN_TRASH));

  await waitFor(() => expect(navigations).toEqual([{ to: "/orders" }]));
  expect(added).toHaveBeenCalledWith(
    expect.objectContaining({ title: "Moved to Trash", description: "Alpha Order" }),
  );
  added.mockRestore();
});

test("a delete that saves leaves the order page without waiting to retry its gone reads", async () => {
  await deleteFromPage(() => Response.json(IN_TRASH), {
    queryClient: createQueryClient(),
    goneOnceDeleted: true,
  });

  await waitFor(() => expect(navigations).toEqual([{ to: "/orders" }]), {
    timeout: 500,
    onTimeout: (error) => error,
  });
});
