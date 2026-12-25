import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";
import { panicOnInvalidEnv } from "./panic-on-invalid-env";

export const env = createEnv({
  clientPrefix: "VITE_",
  client: {
    VITE_SERVER_URL: z.url(),
    VITE_TURNSTILE_SITE_KEY: z.string().min(1),
  },
  shared: {
    // Vite sets DEV: true in the dev server and false in a build.
    DEV: z.boolean().optional().default(false),
  },
  // Vite copies the whole object into the script when code reads it whole, and VITE_BUILD_ID with it.
  runtimeEnvStrict: {
    VITE_SERVER_URL: import.meta.env.VITE_SERVER_URL,
    VITE_TURNSTILE_SITE_KEY: import.meta.env.VITE_TURNSTILE_SITE_KEY,
    DEV: import.meta.env.DEV,
  },
  emptyStringAsUndefined: true,
  onValidationError: panicOnInvalidEnv,
});
