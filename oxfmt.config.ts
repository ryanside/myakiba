import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

export default defineConfig({
  extends: [ultracite],
  ignorePatterns: ["**/*.gen.ts", "**/*.gen.tsx", "packages/mfc/fixtures/*.html"],
  // Agents load this file whole, and a padded table is mostly spaces.
  overrides: [{ files: ["AGENTS.md"], options: { proseWrap: "never" } }],
});
