import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

const UNPADDED_TABLES_FOR_AGENTS = {
  files: ["AGENTS.md"],
  options: { proseWrap: "never" },
} as const;

export default defineConfig({
  extends: [ultracite],
  ignorePatterns: ["**/*.gen.ts", "**/*.gen.tsx", "packages/mfc/fixtures/*.html"],
  overrides: [UNPADDED_TABLES_FOR_AGENTS],
});
