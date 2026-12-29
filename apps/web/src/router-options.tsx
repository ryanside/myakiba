import { Loader3Icon } from "@/components/icons/loader-3-icon";
import { NotFound } from "@/components/errors/not-found";
import { RouteError } from "@/components/errors/route-error";

export const routerOptions = {
  defaultPreload: "intent",
  defaultPreloadStaleTime: 0,
  defaultPendingComponent: () => (
    <div className="flex min-h-dvh items-center justify-center pt-8">
      <Loader3Icon className="animate-spin" />
    </div>
  ),
  defaultNotFoundComponent: NotFound,
  defaultErrorComponent: RouteError,
  scrollRestoration: true,
} as const;
