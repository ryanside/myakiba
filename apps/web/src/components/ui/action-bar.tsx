import * as React from "react";
import * as ReactDOM from "react-dom";
import { Button } from "@/components/ui/button";
import { useComposedRefs } from "@/lib/compose-refs";
import { isComposingKey } from "@/lib/composing-key";
import { loadFontIfPossible } from "@/lib/load-font";
import { cn } from "@/lib/utils";
import { useAsRef } from "@/hooks/use-as-ref";

const ROOT_NAME = "ActionBar";
const ITEM_NAME = "ActionBarItem";
const CLOSE_NAME = "ActionBarClose";

type DivProps = React.ComponentProps<"div">;

type RootElement = React.ComponentRef<typeof ActionBar>;
type ItemElement = React.ComponentRef<typeof ActionBarItem>;
type CloseElement = React.ComponentRef<typeof ActionBarClose>;

function focusFirst(candidates: React.RefObject<HTMLElement | null>[], preventScroll = false) {
  const PREVIOUSLY_FOCUSED_ELEMENT = document.activeElement;
  for (const candidateRef of candidates) {
    const candidate = candidateRef.current;
    if (!candidate) continue;
    if (candidate === PREVIOUSLY_FOCUSED_ELEMENT) return;
    candidate.focus({ preventScroll });
    if (document.activeElement !== PREVIOUSLY_FOCUSED_ELEMENT) return;
  }
}

interface ItemData {
  id: string;
  ref: React.RefObject<ItemElement | null>;
  disabled: boolean;
}

interface ActionBarContextValue {
  onOpenChange?: (open: boolean) => void;
}

const ActionBarContext = React.createContext<ActionBarContextValue | null>(null);

function useActionBarContext(consumerName: string) {
  const context = React.useContext(ActionBarContext);
  if (!context) {
    throw new Error(`\`${consumerName}\` must be used within \`${ROOT_NAME}\``);
  }
  return context;
}

interface FocusContextValue {
  tabStopId: string | null;
  onItemFocus: (nextTabStopId: string) => void;
  onItemShiftTab: () => void;
  onFocusableItemAdd: () => void;
  onFocusableItemRemove: () => void;
  onItemRegister: (item: ItemData) => void;
  onItemUnregister: (id: string) => void;
  getItemsInPageOrder: () => ItemData[];
}

const FocusContext = React.createContext<FocusContextValue | null>(null);

function useFocusContext(consumerName: string) {
  const context = React.useContext(FocusContext);
  if (!context) {
    throw new Error(`\`${consumerName}\` must be used within \`FocusProvider\``);
  }
  return context;
}

type PresenceState = "starting" | "open" | "ending" | "closed";

function usePresence(
  open: boolean,
  elementRef: React.RefObject<HTMLElement | null>,
): PresenceState {
  const [state, setState] = React.useState<PresenceState>(open ? "starting" : "closed");
  const [previousOpen, setPreviousOpen] = React.useState(open);

  if (open !== previousOpen) {
    setPreviousOpen(open);
    if (open) setState(state === "ending" ? "open" : "starting");
    else if (state !== "closed") setState("ending");
  }

  React.useLayoutEffect(() => {
    const element = elementRef.current;
    if (state !== "starting" || !element) return;
    // Lay out the starting style before leaving it, so the entrance transitions from it.
    element.getBoundingClientRect();
    setState("open");
  }, [state, elementRef]);

  React.useEffect(() => {
    if (state !== "ending") return;
    let cancelled = false;
    const finished = (elementRef.current?.getAnimations() ?? []).map(
      (animation) => animation.finished,
    );
    async function unmountAfterExit(): Promise<void> {
      try {
        await Promise.all(finished);
      } catch {
        return;
      }
      if (!cancelled) setState("closed");
    }
    void unmountAfterExit();
    return () => {
      cancelled = true;
    };
  }, [state, elementRef]);

  return state;
}

const BOTTOM_OFFSET = 16;
let coveredHeight = 0;

function fitRoomBelowPage() {
  const { body } = document;
  const room = Number.parseFloat(body.style.paddingBottom) || 0;
  const contentEnd = body.getBoundingClientRect().bottom - room;
  const roomInSight = Math.min(room, window.scrollY, window.innerHeight - contentEnd);
  const nextRoom = Math.max(coveredHeight, roomInSight);
  body.style.paddingBottom = nextRoom === 0 ? "" : `${nextRoom}px`;
  if (nextRoom === 0) window.removeEventListener("scroll", fitRoomBelowPage);
}

function useRoomBelowPage(barRef: React.RefObject<HTMLElement | null>, isCovering: boolean) {
  React.useLayoutEffect(() => {
    const bar = barRef.current;
    if (!isCovering || !bar) return;
    const observer = new ResizeObserver(() => {
      coveredHeight = bar.offsetHeight + BOTTOM_OFFSET;
      fitRoomBelowPage();
    });
    observer.observe(bar);
    window.addEventListener("scroll", fitRoomBelowPage, { passive: true });
    return () => {
      observer.disconnect();
      coveredHeight = 0;
      fitRoomBelowPage();
    };
  }, [barRef, isCovering]);
}

const layoutWidth = (element: HTMLElement) => Number.parseFloat(getComputedStyle(element).width);

function stackIfWiderThanWindow(bar: HTMLElement) {
  bar.toggleAttribute("data-stacked", false);
  bar.style.maxWidth = "none";
  const oneRowWidth = layoutWidth(bar);
  bar.style.maxWidth = "";
  bar.toggleAttribute("data-stacked", oneRowWidth > layoutWidth(bar));
}

function useStackedWhenNarrow(barRef: React.RefObject<HTMLElement | null>) {
  React.useLayoutEffect(() => {
    if (barRef.current) stackIfWiderThanWindow(barRef.current);
  });
  React.useEffect(() => {
    const measure = () => {
      if (barRef.current) stackIfWiderThanWindow(barRef.current);
    };
    window.addEventListener("resize", measure);
    const measureInItsFont = async () => {
      await loadFontIfPossible('1em "Inter Variable"');
      measure();
    };
    void measureInItsFont();
    return () => window.removeEventListener("resize", measure);
  }, [barRef]);
}

interface ActionBarProps extends DivProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function ActionBar(props: ActionBarProps) {
  const { open = false, onOpenChange, className, style, ref, children, ...rootProps } = props;

  const rootRef = React.useRef<RootElement>(null);
  const presence = usePresence(open, rootRef);
  const [shownChildren, setShownChildren] = React.useState(children);
  if (open && children !== shownChildren) setShownChildren(children);

  const composedRef = useComposedRefs(ref, rootRef);

  const onOpenChangeRef = useAsRef(onOpenChange);

  React.useEffect(() => {
    if (!open) return;

    const ownerDocument = rootRef.current?.ownerDocument ?? document;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || isComposingKey(event)) return;
      if (rootRef.current?.querySelector('[aria-expanded="true"]')) return;
      if (!event.defaultPrevented) onOpenChangeRef.current?.(false);
    }

    ownerDocument.addEventListener("keydown", onKeyDown);
    return () => ownerDocument.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChangeRef]);

  useStackedWhenNarrow(rootRef);
  useRoomBelowPage(rootRef, open);

  const contextValue = React.useMemo<ActionBarContextValue>(
    () => ({ onOpenChange }),
    [onOpenChange],
  );

  if (presence === "closed") return null;

  return (
    <ActionBarContext.Provider value={contextValue}>
      {ReactDOM.createPortal(
        <div
          role="toolbar"
          aria-orientation="horizontal"
          data-slot="action-bar"
          data-starting-style={presence === "starting" ? "" : undefined}
          data-ending-style={presence === "ending" ? "" : undefined}
          inert={presence === "ending"}
          {...rootProps}
          ref={composedRef}
          className={cn(
            "fixed z-50 rounded-lg border bg-card shadow-lg outline-none",
            "transition-[opacity,transform] duration-200 ease-out data-ending-style:duration-150",
            "data-starting-style:opacity-0 data-ending-style:opacity-0",
            "data-starting-style:[transform:translateY(var(--bar-rise))] data-ending-style:[transform:translateY(var(--bar-rise))]",
            "flex w-max max-w-[calc(100vw-1.5rem)] flex-row flex-wrap items-center gap-2 px-2 py-1.5",
            className,
          )}
          style={{
            bottom: `${BOTTOM_OFFSET}px`,
            left: "50%",
            translate: "-50% 0",
            ...style,
          }}
        >
          {open ? children : shownChildren}
        </div>,
        document.body,
      )}
    </ActionBarContext.Provider>
  );
}

function ActionBarSelection(props: DivProps) {
  const { className, ...selectionProps } = props;

  return (
    <div
      data-slot="action-bar-selection"
      {...selectionProps}
      className={cn(
        "flex items-center gap-1 rounded-sm border px-2 py-1 font-medium text-sm tabular-nums in-data-stacked:min-w-0 in-data-stacked:flex-1",
        className,
      )}
    />
  );
}

function ActionBarGroup(props: DivProps) {
  const {
    onBlur: onBlurProp,
    onFocus: onFocusProp,
    onMouseDown: onMouseDownProp,
    className,
    ref,
    ...groupProps
  } = props;

  const [tabStopId, setTabStopId] = React.useState<string | null>(null);
  const [isTabbingBackOut, setIsTabbingBackOut] = React.useState(false);
  const [focusableItemCount, setFocusableItemCount] = React.useState(0);

  const groupRef = React.useRef<HTMLDivElement>(null);
  const composedRef = useComposedRefs(ref, groupRef);
  const isClickFocusRef = React.useRef(false);
  const itemsRef = React.useRef<Map<string, ItemData>>(new Map());

  const onItemFocus = React.useCallback((nextTabStopId: string) => {
    setTabStopId(nextTabStopId);
  }, []);

  const onItemShiftTab = React.useCallback(() => {
    setIsTabbingBackOut(true);
  }, []);

  const onFocusableItemAdd = React.useCallback(() => {
    setFocusableItemCount((prevCount) => prevCount + 1);
  }, []);

  const onFocusableItemRemove = React.useCallback(() => {
    setFocusableItemCount((prevCount) => prevCount - 1);
  }, []);

  const onItemRegister = React.useCallback((item: ItemData) => {
    itemsRef.current.set(item.id, item);
  }, []);

  const onItemUnregister = React.useCallback((id: string) => {
    itemsRef.current.delete(id);
  }, []);

  const getItemsInPageOrder = React.useCallback(() => {
    const items = [...itemsRef.current.values()];
    return [...(groupRef.current?.querySelectorAll("*") ?? [])].flatMap(
      (element) => items.find((item) => item.ref.current === element) ?? [],
    );
  }, []);

  const onBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    onBlurProp?.(event);
    if (event.defaultPrevented) return;

    setIsTabbingBackOut(false);
  };

  const onFocus = (event: React.FocusEvent<HTMLDivElement>) => {
    onFocusProp?.(event);
    if (event.defaultPrevented) return;

    const isKeyboardFocus = !isClickFocusRef.current;
    if (event.target === event.currentTarget && isKeyboardFocus && !isTabbingBackOut) {
      const items = getItemsInPageOrder().filter((item) => !item.disabled);
      const currentItem = items.find((item) => item.id === tabStopId);

      const candidateItems = [currentItem, ...items].filter(Boolean) as ItemData[];
      const candidateRefs = candidateItems.map((item) => item.ref);
      focusFirst(candidateRefs, false);
    }
    isClickFocusRef.current = false;
  };

  const onMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    onMouseDownProp?.(event);
    if (event.defaultPrevented) return;

    isClickFocusRef.current = true;
  };

  const focusContextValue = React.useMemo<FocusContextValue>(
    () => ({
      tabStopId,
      onItemFocus,
      onItemShiftTab,
      onFocusableItemAdd,
      onFocusableItemRemove,
      onItemRegister,
      onItemUnregister,
      getItemsInPageOrder,
    }),
    [
      tabStopId,
      onItemFocus,
      onItemShiftTab,
      onFocusableItemAdd,
      onFocusableItemRemove,
      onItemRegister,
      onItemUnregister,
      getItemsInPageOrder,
    ],
  );

  const GroupPrimitive = "div";

  return (
    <FocusContext.Provider value={focusContextValue}>
      <GroupPrimitive
        role="group"
        data-slot="action-bar-group"
        tabIndex={isTabbingBackOut || focusableItemCount === 0 ? -1 : 0}
        {...groupProps}
        ref={composedRef}
        className={cn(
          "flex max-w-full min-w-0 flex-wrap items-center gap-2 outline-none in-data-stacked:order-last in-data-stacked:w-full",
          className,
        )}
        onBlur={onBlur}
        onFocus={onFocus}
        onMouseDown={onMouseDown}
      />
    </FocusContext.Provider>
  );
}

type ButtonFocusEvent = Parameters<NonNullable<React.ComponentProps<typeof Button>["onFocus"]>>[0];
type ButtonKeyDownEvent = Parameters<
  NonNullable<React.ComponentProps<typeof Button>["onKeyDown"]>
>[0];
type ButtonMouseDownEvent = Parameters<
  NonNullable<React.ComponentProps<typeof Button>["onMouseDown"]>
>[0];

function ActionBarItem(props: React.ComponentProps<typeof Button>) {
  const {
    onFocus: onFocusProp,
    onKeyDown: onKeyDownProp,
    onMouseDown: onMouseDownProp,
    disabled,
    ref,
    ...itemProps
  } = props;

  const itemRef = React.useRef<ItemElement>(null);
  const composedRef = useComposedRefs(ref, itemRef);

  const focusContext = useFocusContext(ITEM_NAME);

  const itemId = React.useId();
  const isTabStop = focusContext.tabStopId === itemId;

  React.useLayoutEffect(() => {
    focusContext.onItemRegister({
      id: itemId,
      ref: itemRef,
      disabled: !!disabled,
    });

    if (!disabled) {
      focusContext.onFocusableItemAdd();
    }

    return () => {
      focusContext.onItemUnregister(itemId);
      if (!disabled) {
        focusContext.onFocusableItemRemove();
      }
    };
  }, [focusContext, itemId, disabled]);

  const onFocus = (event: ButtonFocusEvent) => {
    onFocusProp?.(event);
    if (event.defaultPrevented) return;

    focusContext.onItemFocus(itemId);
  };

  const onKeyDown = (event: ButtonKeyDownEvent) => {
    onKeyDownProp?.(event);
    if (event.defaultPrevented) return;

    if (event.key === "Tab" && event.shiftKey) {
      focusContext.onItemShiftTab();
      return;
    }

    if (event.target !== event.currentTarget) return;

    let focusIntent: "first" | "last" | "prev" | "next" | undefined;

    if (event.key === "ArrowLeft") focusIntent = "prev";
    else if (event.key === "ArrowRight") focusIntent = "next";
    else if (event.key === "Home") focusIntent = "first";
    else if (event.key === "End") focusIntent = "last";

    if (focusIntent !== undefined) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      event.preventDefault();

      const items = focusContext.getItemsInPageOrder().filter((item) => !item.disabled);
      let candidateRefs = items.map((item) => item.ref);

      if (focusIntent === "last") {
        candidateRefs.reverse();
      } else if (focusIntent === "prev" || focusIntent === "next") {
        if (focusIntent === "prev") candidateRefs.reverse();
        const currentIndex = candidateRefs.findIndex(
          (itemRefEntry) => itemRefEntry.current === event.currentTarget,
        );
        candidateRefs = candidateRefs.map(
          (_, index) =>
            candidateRefs[
              (currentIndex + 1 + index) % candidateRefs.length
            ] as React.RefObject<ItemElement | null>,
        );
      }

      queueMicrotask(() => focusFirst(candidateRefs));
    }
  };

  const onMouseDown = (event: ButtonMouseDownEvent) => {
    onMouseDownProp?.(event);
    if (event.defaultPrevented) return;

    if (disabled) {
      event.preventDefault();
    } else {
      focusContext.onItemFocus(itemId);
    }
  };

  return (
    <Button
      type="button"
      data-slot="action-bar-item"
      variant="secondary"
      size="sm"
      disabled={disabled}
      tabIndex={isTabStop ? 0 : -1}
      {...itemProps}
      ref={composedRef}
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      onMouseDown={onMouseDown}
    />
  );
}

type ActionBarCloseProps = React.ComponentProps<"button">;

function ActionBarClose(props: ActionBarCloseProps) {
  const { className, onClick, ...closeProps } = props;

  const { onOpenChange } = useActionBarContext(CLOSE_NAME);

  const onCloseClick = (event: React.MouseEvent<CloseElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;

    onOpenChange?.(false);
  };

  return (
    <button
      type="button"
      data-slot="action-bar-close"
      {...closeProps}
      className={cn(
        "relative rounded-xs opacity-70 outline-none before:absolute before:-inset-1.5 pointer-coarse:before:-inset-3 in-data-stacked:mr-2 hover:opacity-100 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none [&_svg:not([class*='size-'])]:size-3.5 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        className,
      )}
      onClick={onCloseClick}
    />
  );
}

function ActionBarSeparator(props: DivProps) {
  const { className, ...separatorProps } = props;

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-hidden="true"
      data-slot="action-bar-separator"
      {...separatorProps}
      className={cn(
        "h-6 w-px in-data-stacked:hidden in-data-[slot=action-bar-selection]:ml-0.5 in-data-[slot=action-bar-selection]:h-4 in-data-[slot=action-bar-selection]:w-px bg-border",
        className,
      )}
    />
  );
}

export {
  ActionBar,
  ActionBarSelection,
  ActionBarGroup,
  ActionBarItem,
  ActionBarClose,
  ActionBarSeparator,
};
