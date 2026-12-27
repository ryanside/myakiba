import { getRouteApi } from "@tanstack/react-router";
import { getCurrencyLocale } from "@/lib/locale";
import type { Currency, DateFormat } from "@myakiba/contracts/shared/types";

const appRouteApi = getRouteApi("/(app)");

export function useUserPreferences() {
  const { session } = appRouteApi.useRouteContext();
  const currency = session.user.currency as Currency;

  return {
    currency,
    locale: getCurrencyLocale(currency),
    dateFormat: session.user.dateFormat as DateFormat,
  };
}
