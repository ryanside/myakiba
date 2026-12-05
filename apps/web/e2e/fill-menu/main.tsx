import "@fontsource-variable/inter/opsz.css";
import "./fill-menu.css";
import type { ItemFill } from "@myakiba/contracts/collection/fill";
import type { VocabularyResponse } from "@myakiba/contracts/vocabulary/schema";
import { QueryClientProvider } from "@tanstack/react-query";
import { Result } from "better-result";
import { MotionGlobalConfig } from "motion/react";
import { useState } from "react";
import ReactDOM from "react-dom/client";
import { SavedFillMenu } from "@/components/fill/saved-fill-menu";
import { Button } from "@/components/ui/button";
import { createQueryClient } from "@/data/client";

MotionGlobalConfig.skipAnimations = true;
document.documentElement.classList.add("dark");

const term = (value: string) => ({
  value,
  uses: 1,
  ownedUses: 1,
  orderUses: 0,
  lastUsedAt: "2026-01-01T00:00:00.000Z",
});
const vocabulary: VocabularyResponse = {
  shops: [term("Amazon Japan"), term("AmiAmi")],
  tags: [term("Preorder"), term("Prize"), term("Prototype")],
  scales: [],
};
// The Shop and Tags fields read the account's saved terms, and nothing else here asks the server for anything.
Object.defineProperty(window, "fetch", {
  value: async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    return url.pathname.endsWith("/api/vocabulary")
      ? Response.json(vocabulary)
      : Response.json({ message: "Not in this harness" }, { status: 404 });
  },
});

const IDS = new Set(["row1", "row2"]);

function Page() {
  const [filled, setFilled] = useState("");
  const rows = [
    {
      target: "collection",
      ids: IDS,
      onFill: async (_ids: ReadonlySet<string>, fill: ItemFill) => {
        setFilled(`${fill.field}: ${String(fill.value)}`);
        return Result.ok();
      },
    },
  ] as const;
  return (
    <main className="flex h-dvh flex-col items-center justify-between p-4">
      {/* The Add page's menu hangs below its trigger, and an action bar's opens above it. */}
      <SavedFillMenu rows={rows} currency="USD" trigger={<Button>Fill from the top</Button>} />
      <output data-testid="filled">{filled}</output>
      <SavedFillMenu rows={rows} currency="USD" trigger={<Button>Fill from the bottom</Button>} />
    </main>
  );
}

const root = document.querySelector("#app");
if (!root) throw new Error("The harness has no #app");
ReactDOM.createRoot(root).render(
  <QueryClientProvider client={createQueryClient()}>
    <Page />
  </QueryClientProvider>,
);
