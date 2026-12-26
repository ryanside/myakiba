import { useLocation } from "@tanstack/react-router";
import { useCallback } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SETTINGS, settingAnchor } from "./settings-registry";
import type { SettingId } from "./settings-registry";

const ANCHOR_CLASS_NAME =
  "settings-anchor focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring";

const focusedArrivals = new Map<SettingId, string>();

/**
 * Props for the element a search result jumps to. When the URL hash names the setting,
 * the element takes focus and flashes.
 */
export function useSettingAnchor<T extends HTMLElement>(setting: SettingId) {
  const arrival = useLocation({
    select: (location) =>
      location.hash === settingAnchor(setting) ? location.state.__TSR_key : undefined,
  });
  const ref = useCallback(
    (element: T | null) => {
      if (element && arrival !== undefined && focusedArrivals.get(setting) !== arrival) {
        focusedArrivals.set(setting, arrival);
        element.focus({ preventScroll: true });
      }
    },
    [arrival, setting],
  );

  return {
    ref,
    id: settingAnchor(setting),
    tabIndex: -1,
    "data-target": arrival !== undefined || undefined,
    className: ANCHOR_CLASS_NAME,
  };
}

type SettingsRowProps = {
  readonly setting: SettingId;
  readonly htmlFor?: string;
  readonly status?: ReactNode;
  /** Keeps a small control, like a switch, beside the text on a phone too. */
  readonly inline?: boolean;
  readonly children: ReactNode;
};

export function SettingsRow({
  setting,
  htmlFor,
  status,
  inline = false,
  children,
}: SettingsRowProps) {
  const { title, description } = SETTINGS[setting];
  const { className: anchorClassName, ...anchor } = useSettingAnchor<HTMLDivElement>(setting);

  return (
    <div
      {...anchor}
      className={cn(
        "flex gap-3 px-4 py-3.5 xl:items-center xl:justify-between xl:gap-8",
        inline ? "items-center justify-between gap-6" : "flex-col xl:flex-row",
        anchorClassName,
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          {htmlFor ? (
            <label className="text-sm font-medium" htmlFor={htmlFor}>
              {title}
            </label>
          ) : (
            <div className="text-sm font-medium">{title}</div>
          )}
          {status}
        </div>
        <p className="text-pretty text-[13px] leading-snug text-muted-foreground">{description}</p>
      </div>
      <div
        className={cn(
          "flex shrink-0 flex-col gap-2 sm:w-auto sm:max-w-lg sm:items-end",
          inline ? "items-end" : "w-full items-stretch",
        )}
      >
        {children}
      </div>
    </div>
  );
}
