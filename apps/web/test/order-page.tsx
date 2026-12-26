import { mock } from "bun:test";
import type { ReactNode } from "react";
import { stillRouter } from "./still-router";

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

/** The page of the Order "od-alpha", outside a router. */
export const OrderPage = Route.options.component as () => ReactNode;
