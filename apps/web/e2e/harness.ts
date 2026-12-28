import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import type { UserConfig } from "vite";

export const harness = (root: string): UserConfig => ({
  root,
  plugins: [tailwindcss(), react()],
  resolve: { alias: { "@": path.join(import.meta.dirname, "../src") } },
});
