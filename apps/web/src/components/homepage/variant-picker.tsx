import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";
import { chooseVariant, useVariant, VARIANTS } from "./variants";
import type { VariantKind } from "./variants";

const OPTION =
  "rounded-full px-3 py-1.5 text-left text-sm whitespace-nowrap color-motion focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-foreground aria-pressed:text-background disabled:text-muted-foreground/60 not-disabled:not-aria-pressed:hover:bg-muted";

function Row({
  kind,
  label,
  onChoose,
}: {
  readonly kind: VariantKind;
  readonly label: string;
  readonly onChoose: () => void;
}) {
  const chosen = useVariant(kind);
  return (
    <fieldset className="flex min-w-0 flex-col gap-1">
      <legend className="mb-1 px-3 text-xs text-muted-foreground">{label}</legend>
      {VARIANTS[kind].map(({ key, name, ready }) => (
        <button
          key={key}
          type="button"
          disabled={!ready}
          aria-pressed={chosen === key}
          onClick={() => {
            chooseVariant(kind, key);
            onChoose();
          }}
          className={OPTION}
        >
          {name}
          {ready ? null : " (being built)"}
        </button>
      ))}
    </fieldset>
  );
}

/** Waits a frame, so the new variant has its height before the page moves to it. */
const jump = (top: number) => () =>
  requestAnimationFrame(() => window.scrollTo({ top, behavior: "instant" }));

/** Temporary: switches the hero, the footer and the effect between their candidates. */
export function VariantPicker() {
  const [open, setOpen] = useState(() => window.innerWidth >= 640);
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <aside
      aria-label="Variant picker"
      className={cn(
        "fixed bottom-4 left-4 z-50 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl bg-popover p-2 text-popover-foreground shadow-lg ring-1 ring-foreground/12",
        open && "w-64",
      )}
    >
      {open ? (
        <div className="mb-2 flex flex-col gap-3 pt-1">
          <Row kind="effect" label="Effect" onChoose={() => {}} />
          <Row kind="hero" label="Hero" onChoose={jump(0)} />
          <Row kind="footer" label="Footer" onChoose={jump(1e6)} />
        </div>
      ) : null}
      <div className="flex gap-1">
        <Button size="sm" variant="secondary" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "Hide" : "Variants"}
        </Button>
        {open ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          >
            {resolvedTheme === "dark" ? "Show light mode" : "Show dark mode"}
          </Button>
        ) : null}
      </div>
    </aside>
  );
}
