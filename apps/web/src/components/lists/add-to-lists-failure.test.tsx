import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { answerOrderItems } from "../../../test/orders-list";
import { stillRouter } from "../../../test/still-router";

const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  useParams: () => ({ id: "od-alpha" }),
  useNavigate: () => async () => {},
  useRouter: () => stillRouter,
  useLocation: () => "/orders/od-alpha",
  getRouteApi: () => ({
    useRouteContext: () => ({ session: { user: { currency: "USD", dateFormat: "MM/DD/YYYY" } } }),
  }),
  Link: ({ children }: { readonly children: ReactNode }) => <a href="#link">{children}</a>,
}));

const { Route } = await import("@/routes/(app)/orders_.$id");
const { createQueryClient } = await import("@/data/client");
const OrderPage = Route.options.component as () => ReactNode;

const realFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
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

const OPTIONS = { lists: [{ id: "l1", title: "Grails", memberCount: 0 }] };

type Write = { readonly url: string; readonly method: string };

function serve(answerWrite: (write: Write) => Response) {
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.includes("/lists/targets/options")) return Response.json(OPTIONS);
      if (method !== "GET") return answerWrite({ url, method });
      if (url.includes("/item-releases")) return Response.json([]);
      if (url.includes("/items")) return answerOrderItems(new URL(url));
      return Response.json(ORDER);
    },
    { preconnect: realFetch.preconnect },
  );
}

async function openAddToLists(answerWrite: (write: Write) => Response) {
  serve(answerWrite);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <OrderPage />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: "Alpha Order" });
  act(() => screen.getByRole("button", { name: "Add to List" }).click());
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByText("Grails");
  return dialog;
}

test("a List that fails to create shows the inline error and keeps the dialog open", async () => {
  const dialog = await openAddToLists(() => new Response("Failed to create list", { status: 500 }));
  const user = userEvent.setup();

  await user.type(within(dialog).getByPlaceholderText("List title"), "Shelf");
  await user.click(within(dialog).getByRole("button", { name: "Create" }));

  expect(await within(dialog).findByText("Couldn't create List. Try again.")).toBeTruthy();
  expect(screen.getByRole("dialog")).toBe(dialog);
});

test("an add that fails keeps the dialog open with its inline error", async () => {
  const dialog = await openAddToLists(
    () => new Response("Failed to add to Lists", { status: 500 }),
  );
  const user = userEvent.setup();

  await user.click(within(dialog).getByRole("checkbox"));
  await user.click(within(dialog).getByRole("button", { name: "Save" }));

  expect(await within(dialog).findByText("Couldn't add to Lists. Try again.")).toBeTruthy();
  expect(screen.getByRole("dialog")).toBe(dialog);
});

test("an add that saves closes the dialog", async () => {
  const dialog = await openAddToLists(() => Response.json({ addedCount: 1 }));
  const user = userEvent.setup();

  await user.click(within(dialog).getByRole("checkbox"));
  await user.click(within(dialog).getByRole("button", { name: "Save" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("a removal whose refresh fails once keeps the dialog and its unsaved choice", async () => {
  let inGrails = true;
  let refreshFailures = 0;
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === "DELETE" && url.endsWith("/lists/targets")) {
        inGrails = false;
        // The removal refreshes the page's Lists line and the dialog. Each refresh fails once.
        refreshFailures = 2;
        return Response.json({ listId: "l1", removedCount: 1 });
      }
      if (url.includes("/lists/targets/options")) {
        if (refreshFailures > 0) {
          refreshFailures -= 1;
          return new Response("Service unavailable", { status: 503 });
        }
        return Response.json({
          lists: [
            { id: "l1", title: "Grails", memberCount: inGrails ? 1 : 0 },
            { id: "l2", title: "Display shelf", memberCount: 0 },
          ],
        });
      }
      if (url.includes("/item-releases")) return Response.json([]);
      if (url.includes("/items")) return answerOrderItems(new URL(url));
      return Response.json(ORDER);
    },
    { preconnect: realFetch.preconnect },
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <OrderPage />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: "Alpha Order" });
  act(() => screen.getByRole("button", { name: "Add to List" }).click());
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByText("Display shelf");
  const user = userEvent.setup();

  await user.click(within(dialog).getByRole("checkbox", { name: "Display shelf" }));
  await user.click(
    within(dialog).getByRole("button", { name: "Remove 1 selected Order from Grails" }),
  );

  await waitFor(
    () =>
      expect(
        within(dialog).queryAllByRole("button", { name: "Remove 1 selected Order from Grails" }),
      ).toHaveLength(0),
    { timeout: 4000, onTimeout: (error) => error },
  );
  expect(dialog.textContent?.includes("The server didn't answer.")).toBe(false);
  expect(
    within(dialog).getByRole("checkbox", { name: "Display shelf" }).getAttribute("aria-checked"),
  ).toBe("true");
});
