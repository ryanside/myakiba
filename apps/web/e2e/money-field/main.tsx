import "@fontsource-variable/inter/opsz.css";
import "./money-field.css";
import { CURRENCIES } from "@myakiba/contracts/shared/constants";
import { Result } from "better-result";
import { useState } from "react";
import ReactDOM from "react-dom/client";
import { InlineCurrencyCell } from "@/components/cells/inline-currency-cell";
import { getCurrencyLocale } from "@/lib/locale";

/** A Price cell in the currency and at the amount the address names, and the last amount it saved. */
function Page() {
  const query = new URLSearchParams(location.search);
  const currency = CURRENCIES.find((code) => code === query.get("currency")) ?? "USD";
  const [saved, setSaved] = useState<number | null>(null);
  return (
    <main className="grid w-60 gap-4 p-4">
      <InlineCurrencyCell
        label="Price"
        value={saved ?? Number(query.get("value"))}
        zeroAsEmpty
        currency={currency}
        locale={getCurrencyLocale(currency)}
        onSubmit={async (amount) => {
          setSaved(amount);
          return Result.ok();
        }}
      />
      <output data-testid="saved">{saved}</output>
      <textarea aria-label="Copy from" />
    </main>
  );
}

const root = document.querySelector("#app");
if (!root) throw new Error("The harness has no #app");
ReactDOM.createRoot(root).render(<Page />);
