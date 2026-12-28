import { mock } from "bun:test";
import type { ReactNode } from "react";
import { stillRouter } from "./still-router";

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
