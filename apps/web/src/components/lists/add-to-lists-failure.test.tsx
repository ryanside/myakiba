import { expect, jest, test } from "bun:test";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { order } from "../../../test/order";
import { mockOrderPage } from "../../../test/order-page";
import { answerOrderItems } from "../../../test/orders-list";
import { answerFetch } from "../../../test/fetch";
import { runOnFakeTime } from "../../../test/fake-time";

runOnFakeTime();

const OrderPage = await mockOrderPage();

const { createQueryClient } = await import("@/data/client");

const ORDER = {
  ...order,
  orderId: "od-alpha",
  title: "Alpha Order",
  orderDate: "2026-10-01",
  paid: true,
  total: 0,
  shippingFee: 0,
  itemCount: 0,
};

const READERS_OF_LIST_OPTIONS = ["the page's Lists line", "the Add to Lists dialog"];

const OPTIONS = { lists: [{ id: "l1", title: "Grails", memberCount: 0 }] };

type Write = { readonly url: string; readonly method: string };

function serve(answerWrite: (write: Write) => Response) {
  answerFetch(async ({ url, method }) => {
    if (url.includes("/lists/targets/options")) return Response.json(OPTIONS);
    if (method !== "GET") return answerWrite({ url, method });
    if (url.includes("/item-releases")) return Response.json([]);
    if (url.includes("/items")) return answerOrderItems(new URL(url));
    return Response.json(ORDER);
  });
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
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

  await user.type(within(dialog).getByPlaceholderText("List title"), "Shelf");
  await user.click(within(dialog).getByRole("button", { name: "Create" }));

  expect(await within(dialog).findByText("Couldn't create List. Try again.")).toBeTruthy();
  expect(screen.getByRole("dialog")).toBe(dialog);
});

test.each([
  [
    "a full account",
    { status: 409, text: "You have reached the limit of 1,000 Lists." },
    "You have reached the limit of 1,000 Lists.",
  ],
  [
    "too many Lists in an hour",
    { status: 429, text: "Rate limit exceeded, try again in 1800 seconds" },
    "You've created a lot of Lists this hour. Try again later.",
  ],
])(
  "a List refused for %s says why and keeps the typed title",
  async (_, { status, text }, shown) => {
    const dialog = await openAddToLists(() => new Response(text, { status }));
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const title = within(dialog).getByPlaceholderText<HTMLInputElement>("List title");

    await user.type(title, "Shelf");
    await user.click(within(dialog).getByRole("button", { name: "Create" }));

    expect(await within(dialog).findByText(shown)).toBeTruthy();
    expect(title.value).toBe("Shelf");
  },
);

test("an add that fails keeps the dialog open with its inline error", async () => {
  const dialog = await openAddToLists(
    () => new Response("Failed to add to Lists", { status: 500 }),
  );
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

  await user.click(within(dialog).getByRole("checkbox"));
  await user.click(within(dialog).getByRole("button", { name: "Save" }));

  expect(await within(dialog).findByText("Couldn't add to Lists. Try again.")).toBeTruthy();
  expect(screen.getByRole("dialog")).toBe(dialog);
});

test.each([
  ["Lists that are full", { status: 409, text: "Your Lists are full." }, "Your Lists are full."],
  [
    "too many adds in an hour",
    { status: 429, text: "Rate limit exceeded, try again in 1800 seconds" },
    "You've added to Lists a lot this hour. Try again later.",
  ],
])("an add refused for %s says why and keeps the choice", async (_, { status, text }, shown) => {
  const dialog = await openAddToLists(() => new Response(text, { status }));
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

  await user.click(within(dialog).getByRole("checkbox"));
  await user.click(within(dialog).getByRole("button", { name: "Save" }));

  expect(await within(dialog).findByText(shown)).toBeTruthy();
  expect(within(dialog).getByRole("checkbox").getAttribute("aria-checked")).toBe("true");
});

test("an add that saves closes the dialog", async () => {
  const dialog = await openAddToLists(() => Response.json({ addedCount: 1 }));
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

  await user.click(within(dialog).getByRole("checkbox"));
  await user.click(within(dialog).getByRole("button", { name: "Save" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

test("a removal whose refresh fails once keeps the dialog and its unsaved choice", async () => {
  let inGrails = true;
  let refreshFailures = 0;
  answerFetch(async ({ url, method }) => {
    if (method === "DELETE" && url.endsWith("/lists/targets")) {
      inGrails = false;
      refreshFailures = READERS_OF_LIST_OPTIONS.length;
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
  });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <OrderPage />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { name: "Alpha Order" });
  act(() => screen.getByRole("button", { name: "Add to List" }).click());
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByText("Display shelf");
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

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
