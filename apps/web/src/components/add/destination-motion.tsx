import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { useLayoutEffect, useRef } from "react";
import type { ReactNode, RefObject } from "react";
import { easing, keyJustPressed, motionEase, motionOff } from "@/lib/motion-policy";
import { cn } from "@/lib/utils";

const SLIDE_MS = 220;
const COLUMNS_FADE_MS = 150;
const AT_REST = "translateY(0px)";

type Move = {
  readonly fromY: number;
  readonly toY: number;
  readonly inMs: number;
  readonly outMs: number;
  readonly delayMs: number;
};

function variantsOf({ fromY, toY, inMs, outMs, delayMs }: Move) {
  return {
    from: { opacity: 0, transform: `translateY(${fromY}px)` },
    at: (instant: boolean) => ({
      opacity: 1,
      transform: AT_REST,
      transition: {
        duration: instant ? 0 : inMs / 1000,
        delay: instant ? 0 : delayMs / 1000,
        ease: motionEase("--ease-out"),
      },
      transitionEnd: { transform: "none" },
    }),
    gone: (instant: boolean) => ({
      opacity: 0,
      transform: `translateY(${toY}px)`,
      transition: { duration: instant ? 0 : outMs / 1000, ease: motionEase("--ease-out") },
    }),
  };
}

export const WORDS = variantsOf({ fromY: 3, toY: -2, inMs: 160, outMs: 60, delayMs: 40 });

export const BUTTON_WORDS = variantsOf({ fromY: 3, toY: 0, inMs: 150, outMs: 0, delayMs: 30 });

const ORDER = variantsOf({ fromY: -4, toY: -2, inMs: 170, outMs: 90, delayMs: 50 });

export function Swap({
  move,
  id,
  element = "span",
  className,
  children,
}: {
  readonly move: ReturnType<typeof variantsOf>;
  readonly id: string | null;
  readonly element?: "span" | "div";
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const instant = keyJustPressed();
  const Element = element === "div" ? motion.div : motion.span;
  return (
    <AnimatePresence initial={false} mode="popLayout" custom={instant}>
      {id === null ? null : (
        <Element
          key={id}
          custom={instant}
          variants={move}
          initial="from"
          animate="at"
          exit="gone"
          className={cn("block", className)}
        >
          {children}
        </Element>
      )}
    </AnimatePresence>
  );
}

function OrderBody({ children }: { readonly children: ReactNode }) {
  const present = useIsPresent();
  return (
    <div inert={!present} className="pt-4">
      {children}
    </div>
  );
}

export function OrderSwap({
  id,
  children,
}: {
  readonly id: string | null;
  readonly children: ReactNode;
}) {
  return (
    <Swap move={ORDER} id={id} element="div" className="w-full">
      <OrderBody>{children}</OrderBody>
    </Swap>
  );
}

export function useSlide<T extends HTMLElement>(change: string | null) {
  const ref = useRef<T>(null);
  const settled = useRef<number | null>(null);
  const seen = useRef(change);
  const flight = useRef<Animation | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element?.parentElement) return;
    const { parentElement } = element;
    const top = () =>
      element.getBoundingClientRect().top - parentElement.getBoundingClientRect().top;
    if (seen.current === change) {
      if (!flight.current) settled.current = top();
      return;
    }
    seen.current = change;
    const shown = top();
    flight.current?.cancel();
    flight.current = null;
    const layout = top();
    const from = (settled.current ?? layout) - layout + (shown - layout);
    settled.current = layout;
    if (Math.abs(from) < 0.5 || motionOff()) return;
    const animation = element.animate(
      [{ transform: `translateY(${from}px)` }, { transform: AT_REST }],
      {
        duration: SLIDE_MS,
        easing: easing(from < 0 ? "--ease-out" : "--ease-in-out"),
      },
    );
    flight.current = animation;
    animation.onfinish = () => {
      flight.current = null;
    };
  });

  return ref;
}

export function useColumnsFade(frame: RefObject<HTMLElement | null>, columnsHidden: boolean) {
  const seen = useRef(columnsHidden);
  useLayoutEffect(() => {
    if (seen.current === columnsHidden) return;
    seen.current = columnsHidden;
    if (motionOff()) return;
    for (const group of frame.current?.querySelectorAll("thead, tbody") ?? []) {
      for (const running of group.getAnimations()) running.cancel();
      group.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: COLUMNS_FADE_MS,
        easing: easing("--ease-out"),
      });
    }
  }, [columnsHidden, frame]);
}
