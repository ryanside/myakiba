import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

export default defineConfig({
  extends: [ultracite],
  ignorePatterns: ["**/*.gen.ts", "**/*.gen.tsx", "packages/mfc/fixtures/*.html"],
  overrides: [{ files: ["AGENTS.md"], options: { proseWrap: "never" } }],
});
