import { mock } from "bun:test";
import type { ComponentProps, ReactNode } from "react";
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
    Link: (props: Pick<ComponentProps<"a">, "children" | "aria-label">) => (
      <a href="#link" aria-label={props["aria-label"]}>
        {props.children}
      </a>
    ),
  }));
  const { Route } = await import("@/routes/(app)/orders_.$id");
  return Route.options.component as () => ReactNode;
}
