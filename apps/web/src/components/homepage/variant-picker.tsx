import { useState } from "react";
import { useTheme } from "next-themes";
import { chooseVariant, useVariant, VARIANTS } from "./variants";
import type { VariantKind } from "./variants";

const CHIP =
  "h-6 min-w-6 rounded-full px-1.5 text-xs color-motion focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-foreground aria-pressed:text-background not-aria-pressed:hover:bg-muted";

function Choices({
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
    <div
      role="group"
      aria-label={label}
      className="flex items-center border-border sm:border-r sm:pr-1.5"
    >
      {kind === "effect" ? null : (
        <span aria-hidden className="pr-1 pl-1.5 text-xs text-muted-foreground">
          {label}
        </span>
      )}
      {VARIANTS[kind].map(({ key, short, name }) => (
        <button
          key={key}
          type="button"
          title={name}
          aria-label={name}
          aria-pressed={chosen === key}
          onClick={() => {
            chooseVariant(kind, key);
            onChoose();
          }}
          className={CHIP}
        >
          {short}
        </button>
      ))}
    </div>
  );
}

/** Waits a frame, so the new variant has its height before the page moves to it. */
const jump = (top: number) => () =>
  requestAnimationFrame(() => window.scrollTo({ top, behavior: "instant" }));

/** Temporary: switches the hero, the footer and the effect between their candidates. */
export function VariantPicker() {
  const [open, setOpen] = useState(() => window.innerWidth >= 640);
  const { resolvedTheme, setTheme } = useTheme();
  const other = resolvedTheme === "dark" ? "light" : "dark";
  return (
    <aside
      aria-label="Variant picker"
      className="fixed bottom-2 left-2 z-50 flex items-start gap-1 rounded-2xl max-sm:flex-col sm:items-center bg-popover p-0.5 text-popover-foreground shadow-md ring-1 ring-foreground/12"
    >
      {open ? (
        <>
          <Choices kind="effect" label="Effect" onChoose={() => {}} />
          <Choices kind="hero" label="Hero" onChoose={jump(0)} />
          <Choices kind="footer" label="Footer" onChoose={jump(1e6)} />
          <button
            type="button"
            title={`Show ${other} mode`}
            aria-label={`Show ${other} mode`}
            onClick={() => setTheme(other)}
            className={CHIP}
          >
            {other === "dark" ? "☾" : "☀"}
          </button>
        </>
      ) : null}
      <button
        type="button"
        title={open ? "Hide the switcher" : "Show the switcher"}
        aria-label={open ? "Hide the switcher" : "Show the switcher"}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={CHIP}
      >
        {open ? "×" : "⇄"}
      </button>
    </aside>
  );
}
