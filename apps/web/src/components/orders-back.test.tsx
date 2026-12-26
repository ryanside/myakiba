import { afterEach, expect, setDefaultTimeout, test } from "bun:test";
import { cleanup, configure, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { orderFiltersSchema } from "@myakiba/contracts/orders/schema";
import OrdersDataGrid from "@/components/orders/orders-data-grid";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { collectionItem } from "../../test/collection-item";
import { order } from "../../test/order";
import { answerOrders } from "../../test/orders-list";

configure({ asyncUtilTimeout: 4000 });
setDefaultTimeout(20_000);

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

afterEach(() => {
  cleanup();
  queryClient.clear();
  localStorage.clear();
});

function OrderStub() {
  const router = useRouter();
  return (
    <>
      <button type="button" onClick={() => router.history.back()}>
        Back
      </button>
      <Link to="/orders">All Orders</Link>
    </>
  );
}

test("Back to Orders finds the expanded Order still expanded without a request, and a new visit starts collapsed", async () => {
  const requests: string[] = [];
  stubFetch((request) => {
    const url = new URL(request.url);
    requests.push(url.pathname);
    if (url.pathname.endsWith("/items")) {
      return Response.json({
        items: [collectionItem({ id: "co-miku", itemTitle: "Miku", orderId: "od-alpha" })],
        totalCount: 1,
      });
    }
    return answerOrders(url, [{ ...order, orderId: "od-alpha", title: "Alpha" }]);
  });
  await renderAppRoute(
    "/orders",
    [
      { path: "/orders", component: OrdersDataGrid, validateSearch: orderFiltersSchema },
      { path: "/orders/$id", component: OrderStub, validateSearch: orderFiltersSchema },
    ],
    queryClient,
  );
  const user = userEvent.setup({ delay: null });
  const openOrder = async () => {
    const [link] = await screen.findAllByRole("link", { name: "View Alpha" });
    if (!link) throw new Error("Alpha has no link");
    await user.click(link);
  };
  await screen.findByText("Alpha");
  await user.click(screen.getByRole("button", { name: "Expand row" }));
  await screen.findByText("Miku");

  await openOrder();
  requests.length = 0;
  await user.click(await screen.findByRole("button", { name: "Back" }));
  expect(await screen.findByText("Miku")).toBeDefined();
  expect(requests).toEqual([]);

  await openOrder();
  await user.click(await screen.findByRole("link", { name: "All Orders" }));
  await screen.findByText("Alpha");
  expect(screen.queryByText("Miku")).toBeNull();
});
