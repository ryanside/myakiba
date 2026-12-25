import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const router = {
  history: { canGoBack: () => false, back: () => {} },
  latestLocation: { href: "/", state: {} },
  subscribe: () => () => {},
};
const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  useParams: () => ({ id: "od-alpha" }),
  useNavigate: () => async () => {},
  useRouter: () => router,
  useLocation: () => "/orders/od-alpha",
  getRouteApi: () => ({
    useRouteContext: () => ({ session: { user: { currency: "USD", dateFormat: "MM/DD/YYYY" } } }),
  }),
  Link: ({ children }: { readonly children: ReactNode }) => <a href="#back">{children}</a>,
}));

// A read that got no answer is asked again at once here. A replay runs this at revisions before the module.
const askAgain = await import("@/lib/ask-again").catch(() => null);
if (askAgain) await mock.module("@/lib/ask-again", () => ({ ...askAgain, askAgainDelay: () => 0 }));

const { Route } = await import("@/routes/(app)/orders_.$id");
const OrderPage = Route.options.component as () => ReactNode;

const realFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
});

function answerWith(respond: (url: string) => Promise<Response>) {
  globalThis.fetch = Object.assign((input: RequestInfo | URL) => respond(String(input)), {
    preconnect: realFetch.preconnect,
  });
}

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

function renderOrderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <OrderPage />
    </QueryClientProvider>,
  );
  return queryClient;
}

async function openOrderPage() {
  answerWith(async (url) => {
    if (url.includes("/lists/targets/options")) return Response.json({ lists: [] });
    if (url.includes("/item-releases")) return Response.json([]);
    if (url.includes("/items")) return Response.json({ ids: [], head: [], totalCount: 0 });
    return Response.json(ORDER);
  });
  const queryClient = renderOrderPage();
  await screen.findByRole("heading", { name: "Alpha Order" });
  return queryClient;
}

test.each([
  ["cannot reach the server", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["is answered with a 500", async () => new Response("Failed", { status: 500 })],
])("a refetch that %s keeps the Order and an open Notes draft on screen", async (_name, answer) => {
  const queryClient = await openOrderPage();
  fireEvent.click(screen.getByRole("button", { name: "Add notes, edit Notes" }));
  fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Ask about the box" } });
  answerWith(answer);

  await act(() => queryClient.refetchQueries({ queryKey: ["order", "od-alpha"] }));
  await act(() => Bun.sleep(10));

  expect(screen.getByRole("heading", { name: "Alpha Order" })).toBeTruthy();
  expect(screen.getByLabelText<HTMLTextAreaElement>("Notes").value).toBe("Ask about the box");
});

test.each([
  ["that cannot reach the server", () => Promise.reject(new TypeError("Failed to fetch"))],
  ["answered with a blank 400", async () => new Response(" \n\t ", { status: 400 })],
])("a first load %s shows a readable message on the order page", async (_name, answer) => {
  answerWith(answer);
  renderOrderPage();
  expect(
    await screen.findByText("Couldn't load this order. Check your connection and try again."),
  ).toBeTruthy();
  expect(screen.queryByText(/TypeError/)).toBeNull();
});

test("a refetch of a deleted order shows the server's message on the order page", async () => {
  const queryClient = await openOrderPage();
  answerWith(async () => new Response("Order not found", { status: 404 }));

  await act(() => queryClient.refetchQueries({ queryKey: ["order", "od-alpha"] }));

  expect(await screen.findByText("Order not found")).toBeTruthy();
});
