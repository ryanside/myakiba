import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import type { UserConfig } from "vite";

/** One browser check's page, in the folder `root`, with the app's code and stylesheet. */
export const harness = (root: string): UserConfig => ({
  root,
  plugins: [tailwindcss(), react()],
  resolve: { alias: { "@": path.join(import.meta.dirname, "../src") } },
});
