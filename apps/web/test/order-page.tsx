import { mock } from "bun:test";
import type { ReactNode } from "react";
import { stillRouter } from "./still-router";

/** Mocks the router and gives the page of the Order "od-alpha", to render outside one. Each suite calls this, since a mock another file made can replace this one. */
export async function mockOrderPage() {
  const realRouter = await import("@tanstack/react-router");
  await mock.module("@tanstack/react-router", () => ({
    ...realRouter,
    useParams: () => ({ id: "od-alpha" }),
    useNavigate: () => async () => {},
    useRouter: () => stillRouter,
    useElementScrollRestoration: () => {},
    useLocation: () => "/orders/od-alpha",
    getRouteApi: () => ({
      useRouteContext: () => ({ session: { user: { currency: "USD", dateFormat: "MM/DD/YYYY" } } }),
    }),
    Link: ({ children }: { readonly children: ReactNode }) => <a href="#link">{children}</a>,
  }));
  const { Route } = await import("@/routes/(app)/orders_.$id");
  return Route.options.component as () => ReactNode;
}
