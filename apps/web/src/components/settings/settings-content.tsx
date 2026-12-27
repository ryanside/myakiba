import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { BackLink } from "@/components/ui/back-link";
import { SETTINGS_SECTIONS } from "./settings-registry";
import type { SettingsSectionId } from "./settings-registry";

type SettingsContentProps = {
  readonly section: SettingsSectionId;
  readonly openedByUser: boolean;
  readonly children: ReactNode;
};

export function hasLostFocus(): boolean {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return true;
  // Browsers such as Safari before 17.4 lack checkVisibility. An element with no box has no rects.
  return !(active.checkVisibility?.() ?? active.getClientRects().length > 0);
}

export function SettingsContent({ section, openedByUser, children }: SettingsContentProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { label, description } = SETTINGS_SECTIONS[section];

  useEffect(() => {
    if (openedByUser && hasLostFocus()) headingRef.current?.focus({ preventScroll: true });
  }, [openedByUser]);

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6">
      <BackLink to="/settings" text="Settings" font="sans" className="-my-2 self-start md:hidden" />
      <header className="flex flex-col gap-1">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-medium tracking-tight outline-none"
        >
          {label}
        </h2>
        <p className="text-pretty text-sm text-muted-foreground">{description}</p>
      </header>
      {children}
    </div>
  );
}
