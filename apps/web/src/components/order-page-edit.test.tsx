import { afterEach, expect, mock, setSystemTime, test } from "bun:test";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { UserEvent } from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import type { Order } from "@myakiba/contracts/orders/types";
import { order as baseOrder } from "../../test/order";

const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  useParams: () => ({ id: "od-alpha" }),
  useNavigate: () => async () => {},
  useRouter: () => ({ history: { canGoBack: () => false, back: () => {} } }),
  useLocation: () => "/orders/od-alpha",
  getRouteApi: () => ({
    useRouteContext: () => ({ session: { user: { currency: "USD", dateFormat: "MM/DD/YYYY" } } }),
  }),
  Link: ({ children }: { readonly children: ReactNode }) => <a href="#back">{children}</a>,
}));

const { Route } = await import("@/routes/(app)/orders_.$id");
const OrderPage = Route.options.component as () => ReactNode;

const realFetch = globalThis.fetch;

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  setSystemTime();
});

const LISTED = {
  lists: [{ id: "list", title: "Waiting on", memberCount: 1 }],
};

async function openOrderPage(
  fields: Partial<Order> = {},
  answerWrite = async () => new Response("Order updated successfully"),
) {
  const order: Order = {
    ...baseOrder,
    orderId: "od-alpha",
    title: "Alpha Order",
    shop: "AmiAmi",
    shippingMethod: "EMS",
    notes: "Ask about the box",
    itemCount: 2,
    ...fields,
  };
  const writes: { readonly path: string; readonly body: unknown }[] = [];
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      if (request.method === "PUT") {
        writes.push({ path: pathname, body: await request.json() });
        return answerWrite();
      }
      if (pathname.includes("/lists/targets")) return Response.json(LISTED);
      if (pathname.endsWith("/vocabulary")) {
        return Response.json({ shops: [], tags: [], scales: [] });
      }
      if (pathname.endsWith("/item-releases")) return Response.json([]);
      if (pathname.endsWith("/items")) return Response.json({ items: [], totalCount: 0 });
      return Response.json(order);
    },
    { preconnect: realFetch.preconnect },
  );
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <OrderPage />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: order.title });
  return { user: userEvent.setup(), writes, saved: order };
}

/** Holds each write until its own answer is given. */
function heldWrites() {
  const answers: ((status?: number) => void)[] = [];
  const answerWrite = () =>
    new Promise<Response>((resolve) => {
      answers.push((status = 200) => resolve(new Response("Order updated", { status })));
    });
  return { answers, answerWrite };
}

const press = (user: UserEvent, name: string | RegExp) =>
  user.click(screen.getByRole("button", { name }));

async function choose(user: UserEvent, field: string, option: string) {
  await user.click(screen.getByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
}

async function type(user: UserEvent, trigger: string, text: string) {
  await press(user, trigger);
  await user.clear(document.activeElement as HTMLInputElement);
  await user.keyboard(`${text}{Enter}`);
}

const today = () => {
  const now = new Date();
  const [month, day] = [now.getMonth() + 1, now.getDate()].map((part) =>
    `${part}`.padStart(2, "0"),
  );
  return `${now.getFullYear()}-${month}-${day}`;
};
const pickToday = async (user: UserEvent, trigger: string) => {
  await press(user, trigger);
  await press(user, /^Today, /);
};

type Edit = readonly [
  field: string,
  edit: (user: UserEvent) => Promise<void>,
  order: () => object,
  cascadeOptions: readonly string[],
];

const EDITS: readonly Edit[] = [
  [
    "title",
    (user) => type(user, "Alpha Order, edit Order title", "Beta"),
    () => ({ title: "Beta" }),
    [],
  ],
  [
    "Shop",
    (user) => type(user, "AmiAmi, edit Shop", "Solaris"),
    () => ({ shop: "Solaris" }),
    ["shop"],
  ],
  [
    "status",
    (user) => choose(user, "Status", "Shipped"),
    () => ({ status: "Shipped" }),
    ["status"],
  ],
  [
    "Shipping Method",
    (user) => choose(user, "Shipping method", "DHL"),
    () => ({ shippingMethod: "DHL" }),
    ["shippingMethod"],
  ],
  [
    "Order Date",
    (user) => pickToday(user, "Add date, edit Order Date"),
    () => ({ orderDate: today() }),
    ["orderDate"],
  ],
  [
    "Shipping Date",
    (user) => pickToday(user, "Pending, edit Shipping Date"),
    () => ({ shippingDate: today() }),
    ["shippingDate"],
  ],
  [
    "Collection Date",
    (user) => pickToday(user, "Pending, edit Collection Date"),
    () => ({ collectionDate: today() }),
    ["collectionDate"],
  ],
  [
    "Payment Date",
    (user) => pickToday(user, "Add date, edit Payment Date"),
    () => ({ paymentDate: today() }),
    ["paymentDate"],
  ],
  [
    "Order Release Date",
    (user) => pickToday(user, "Add release date, edit Release Date"),
    () => ({ releaseDate: { start: today(), precision: "day" } }),
    [],
  ],
  ["Taxes", (user) => type(user, "Add, edit Taxes", "12.5"), () => ({ taxes: 1250 }), []],
  [
    "Notes",
    async (user) => {
      await press(user, "Ask about the box, edit Notes");
      await user.keyboard("{Enter}Sent{Control>}{Enter}{/Control}");
    },
    () => ({ notes: "Ask about the box\nSent" }),
    [],
  ],
];

test.each(EDITS)(
  "a %s edit on the page writes that field alone and cascades it when items can hold it",
  async (_field, edit, order, cascadeOptions) => {
    const { user, writes } = await openOrderPage();
    await edit(user);
    await waitFor(() =>
      expect(writes).toEqual([
        { path: "/api/orders/od-alpha", body: { order: order(), cascadeOptions } },
      ]),
    );
  },
);

test("Paid is ticked at once and written to the Order alone", async () => {
  const { user, writes } = await openOrderPage();
  await user.click(screen.getByRole("checkbox", { name: "Paid" }));
  await waitFor(() =>
    expect(writes).toEqual([
      {
        path: "/api/orders/fill",
        body: { orderIds: ["od-alpha"], fill: { field: "paid", value: true } },
      },
    ]),
  );
});

test("edits made while one is saving wait for it, in the order they were made", async () => {
  const { answers, answerWrite } = heldWrites();
  const { user, writes } = await openOrderPage({}, answerWrite);
  await choose(user, "Status", "Shipped");
  await waitFor(() => expect(answers).toHaveLength(1));

  await choose(user, "Status", "Owned");
  await user.click(screen.getByRole("checkbox", { name: "Paid" }));

  expect(screen.getByRole("combobox", { name: "Status" }).textContent).toContain("Owned");
  expect(screen.getByRole("checkbox", { name: "Paid" }).getAttribute("aria-checked")).toBe("true");
  expect(writes).toHaveLength(1);

  answers[0]?.();
  await waitFor(() => expect(answers).toHaveLength(2));
  expect(writes[1]?.body).toMatchObject({ order: { status: "Owned" } });
  expect(writes).toHaveLength(2);

  answers[1]?.();
  await waitFor(() => expect(answers).toHaveLength(3));
  expect(writes[2]?.path).toBe("/api/orders/fill");
  answers[2]?.();
});

test("the Edit Order sheet sends only what changed since it opened, not a date the server set meanwhile", async () => {
  const { answers, answerWrite } = heldWrites();
  const { user, writes, saved } = await openOrderPage({}, answerWrite);
  await choose(user, "Status", "Shipped");
  await waitFor(() => expect(answers).toHaveLength(1));

  await press(user, "Edit");
  await user.type(await screen.findByLabelText("Title"), " Two");
  Object.assign(saved, { status: "Shipped", shippingDate: "2026-03-10" });
  answers[0]?.();
  await waitFor(() => expect(document.body.textContent).toContain("03/10/2026"));
  await press(user, "Update");

  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]?.body).toEqual({ order: { title: "Alpha Order Two" }, cascadeOptions: [] });
  answers[1]?.();
});

test("the Edit Order sheet opens on the edits still waiting to save, and can set them back", async () => {
  const { answers, answerWrite } = heldWrites();
  const { user, writes } = await openOrderPage({}, answerWrite);
  await choose(user, "Status", "Shipped");
  await type(user, "Alpha Order, edit Order title", "Beta");
  await user.click(screen.getByRole("checkbox", { name: "Paid" }));
  expect(answers).toHaveLength(1);

  await press(user, "Edit");
  const title = await screen.findByLabelText<HTMLInputElement>("Title");
  expect(title.value).toBe("Beta");
  const paid = within(screen.getByRole("dialog")).getByRole("checkbox", { name: "Paid" });
  expect(paid.getAttribute("aria-checked")).toBe("true");
  await user.clear(title);
  await user.type(title, "Alpha Order");
  await user.click(paid);
  await press(user, "Update");

  for (const index of [0, 1, 2, 3]) {
    await waitFor(() => expect(answers).toHaveLength(index + 1));
    answers[index]?.();
  }
  expect(writes.map(({ body }) => body)).toEqual([
    { order: { status: "Shipped" }, cascadeOptions: ["status"] },
    { order: { title: "Beta" }, cascadeOptions: [] },
    { orderIds: ["od-alpha"], fill: { field: "paid", value: true } },
    { order: { title: "Alpha Order", paid: false }, cascadeOptions: [] },
  ]);
});

test("a date the server sets with a save shows while that save still waits for the items", async () => {
  const { answers, answerWrite } = heldWrites();
  const { user, saved } = await openOrderPage({}, answerWrite);
  await choose(user, "Status", "Shipped");
  await choose(user, "Status", "Owned");
  await waitFor(() => expect(answers).toHaveLength(1));

  const items = Promise.withResolvers<null>();
  const answered = globalThis.fetch;
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const request = new Request(input, init);
      if (request.url.includes("/items")) await items.promise;
      return answered(request);
    },
    { preconnect: realFetch.preconnect },
  );
  Object.assign(saved, { status: "Shipped", shippingDate: "2026-03-10" });
  answers[0]?.();
  await waitFor(() => expect(document.body.textContent).toContain("03/10/2026"));
  expect(answers).toHaveLength(1);

  items.resolve(null);
  await waitFor(() => expect(answers).toHaveLength(2));
  answers[1]?.();
});

test("with the matching-items box unticked, an edit writes the Order and copies nothing", async () => {
  const { user, writes } = await openOrderPage();
  await user.click(
    screen.getByRole("checkbox", { name: "Also update matching items in this order" }),
  );
  await choose(user, "Status", "Owned");
  await waitFor(() =>
    expect(writes).toEqual([
      {
        path: "/api/orders/od-alpha",
        body: { order: { status: "Owned" }, cascadeOptions: [] },
      },
    ]),
  );
});

test("an Order without items offers no matching-items box", async () => {
  await openOrderPage({ itemCount: 0 });
  expect(screen.queryByRole("checkbox", { name: /matching items/ })).toBeNull();
});

test("blank fields each offer a way in", async () => {
  await openOrderPage({ shop: "", shippingMethod: "n/a", notes: "" });
  expect(screen.getByRole("button", { name: "Add shop, edit Shop" }).textContent).toBe("Add shop");
  expect(screen.getByRole("combobox", { name: "Shipping method" }).textContent).toBe(
    "Add shipping method",
  );
  expect(screen.getByRole("button", { name: "Add notes, edit Notes" })).toBeTruthy();
});

test("Notes and Lists come before the items", async () => {
  await openOrderPage();
  const list = await screen.findByText("Waiting on");
  const notes = screen.getByRole("heading", { name: "Notes" });
  const items = screen.getByRole("heading", { name: /^Items/ });
  expect(notes.compareDocumentPosition(items)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(list.compareDocumentPosition(items)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
});

test("an Ordered Order whose release month has passed says Overdue", async () => {
  setSystemTime(new Date(2026, 6, 1, 12));
  await openOrderPage({ releaseDate: { start: "2026-06-01", precision: "month" } });
  expect(screen.getByText("Overdue")).toBeTruthy();
});

test("an Order still in its release month does not say Overdue", async () => {
  setSystemTime(new Date(2026, 5, 30, 12));
  await openOrderPage({ releaseDate: { start: "2026-06-01", precision: "month" } });
  expect(screen.queryByText("Overdue")).toBeNull();
});
