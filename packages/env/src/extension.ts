import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";
import { panicOnInvalidEnv } from "./panic-on-invalid-env";

export const PRODUCTION_EXTENSION_ORIGINS = {
  WXT_WEB_ORIGIN: "https://myakiba.app",
  WXT_MFC_ORIGIN: "https://myfigurecollection.net",
  WXT_MFC_STATIC_ORIGIN: "https://static.myfigurecollection.net",
} as const;

/** The live site's other address, where the store's extension works as at WXT_WEB_ORIGIN. */
export const PRODUCTION_WWW_ORIGIN = "https://www.myakiba.app";

/** The addresses a build works at. One for a self-hosted site works at the address it names and no other. */
export function webOriginsOf(webOrigin: string): readonly string[] {
  return webOrigin === PRODUCTION_EXTENSION_ORIGINS.WXT_WEB_ORIGIN
    ? [webOrigin, PRODUCTION_WWW_ORIGIN]
    : [webOrigin];
}

function origin(production: string) {
  return z
    .url()
    .default(production)
    .transform((value) => new URL(value).origin);
}

export const env = createEnv({
  clientPrefix: "WXT_",
  client: {
    WXT_WEB_ORIGIN: origin(PRODUCTION_EXTENSION_ORIGINS.WXT_WEB_ORIGIN),
    WXT_MFC_ORIGIN: origin(PRODUCTION_EXTENSION_ORIGINS.WXT_MFC_ORIGIN),
    WXT_MFC_STATIC_ORIGIN: origin(PRODUCTION_EXTENSION_ORIGINS.WXT_MFC_STATIC_ORIGIN),
  },
  runtimeEnv: import.meta.env,
  emptyStringAsUndefined: true,
  onValidationError: panicOnInvalidEnv,
});
