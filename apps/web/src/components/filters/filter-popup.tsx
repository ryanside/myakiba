import { Fragment, createContext, use, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactElement, ReactNode, RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetClose, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { useMediaQuery } from "@/hooks/use-media-query";
import type { PageFilters } from "@/lib/filter-fields";
import { countOf } from "@/lib/list-text";

const STAY_UNDER_TRIGGER = { side: "none", align: "shift" } as const;

type Start = {
  readonly popup: RefObject<HTMLDivElement | null>;
  readonly raisesKeyboard: boolean;
};
/** A phone on its side is wider than `useIsMobile` and too short for a menu under its button. */
const SHORT_WINDOW = "(max-height: 30rem)";

const StartContext = createContext<Start | null>(null);

export function StartIn({ part }: { readonly part: RefObject<HTMLElement | null> }): null {
  const start = use(StartContext);
  useLayoutEffect(() => {
    const target = start?.raisesKeyboard ? start.popup : part;
    target.current?.focus({ preventScroll: true });
  }, [start, part]);
  return null;
}

const matchesText = (total: number | undefined, noun: PageFilters["noun"]): string => {
  if (total === undefined) return `Show ${noun}s`;
  return total === 0 ? `No ${noun}s match` : `Show ${countOf(total, noun)}`;
};

type OpenChangeDetails = { readonly reason: string; readonly cancel: () => void };

export function FilterPopup({
  trigger,
  label,
  open,
  onOpenChange,
  onClosed,
  onEscape,
  noun,
  total,
  children,
}: {
  readonly trigger: ReactElement;
  readonly label: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onClosed?: () => void;
  readonly onEscape?: () => boolean;
  readonly noun: PageFilters["noun"];
  readonly total: number | undefined;
  readonly children: ReactNode;
}): React.JSX.Element {
  const isNarrow = useIsMobile();
  const isShort = useMediaQuery(SHORT_WINDOW);
  const fitsSheet = isNarrow || isShort;
  const [openedAsSheet, setOpenedAsSheet] = useState(fitsSheet);
  const isSheet = open ? openedAsSheet : fitsSheet;
  const isTouched = useMediaQuery("(pointer: coarse)");
  const raisesKeyboard = isSheet || isTouched;
  const popup = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [openings, setOpenings] = useState(0);
  const start = useMemo(() => ({ popup, raisesKeyboard }), [raisesKeyboard]);

  const handleOpenChange = (next: boolean, details: OpenChangeDetails): void => {
    if (next) {
      setOpenings((count) => count + 1);
      setOpenedAsSheet(fitsSheet);
      onOpenChange(true);
      return;
    }
    leaveField(popup.current);
    if (details.reason === "escape-key" && onEscape?.()) details.cancel();
    else onOpenChange(false);
  };

  const root = {
    open,
    onOpenChange: handleOpenChange,
    onOpenChangeComplete: (isOpen: boolean) => {
      if (!isOpen) onClosed?.();
    },
  };
  const content = {
    ref: popup,
    "aria-label": label,
    initialFocus: raisesKeyboard ? popup : true,
    finalFocus: () => {
      const { activeElement } = document;
      const isElsewhere =
        activeElement !== null &&
        activeElement !== document.body &&
        !popup.current?.contains(activeElement);
      if (isElsewhere) return false;
      return opener.current?.isConnected ? opener.current : filtersButton();
    },
  };
  const levels = (
    <StartContext value={start}>
      <Fragment key={openings}>{children}</Fragment>
    </StartContext>
  );

  if (isSheet) {
    return (
      <Sheet {...root}>
        <SheetTrigger ref={opener} render={trigger} />
        <SheetContent
          {...content}
          side="bottom"
          showCloseButton={false}
          className="max-h-[85dvh] gap-2 rounded-t-3xl bg-popover p-2 pb-[max(--spacing(2),env(safe-area-inset-bottom))] outline-none data-[side=bottom]:h-128"
        >
          <div className="flex min-h-0 flex-1 flex-col">{levels}</div>
          <SheetClose render={<Button className="h-11 w-full shrink-0" />}>
            {matchesText(total, noun)}
          </SheetClose>
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover {...root}>
      <PopoverTrigger ref={opener} render={trigger} />
      <PopoverContent
        {...content}
        align="start"
        collisionAvoidance={STAY_UNDER_TRIGGER}
        disableAnchorTracking
        className="max-h-[max(var(--available-height),12rem)] w-70 gap-0 overflow-hidden p-0"
      >
        {levels}
      </PopoverContent>
    </Popover>
  );
}

export const filtersButton = (): HTMLElement | null =>
  document.querySelector<HTMLElement>("[data-filters-trigger]");

/** An amount applies when its field loses focus. Closing does not always take the focus first. */
function leaveField(popup: HTMLElement | null): void {
  const { activeElement } = document;
  if (activeElement instanceof HTMLInputElement && popup?.contains(activeElement))
    activeElement.blur();
}
