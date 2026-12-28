import { getRouteApi } from "@tanstack/react-router";
import { getCurrencyLocale } from "@/lib/locale";

const appRouteApi = getRouteApi("/(app)");

export function useUserPreferences() {
  const { session } = appRouteApi.useRouteContext();
  const currency = session.user.currency;

  return {
    currency,
    locale: getCurrencyLocale(currency),
    dateFormat: session.user.dateFormat,
  };
}
