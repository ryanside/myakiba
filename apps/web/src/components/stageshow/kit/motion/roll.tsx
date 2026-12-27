import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { useMotionOff } from "../reduced-motion";
import "./roll.css";

type Side = "start" | "end";

type RollProps = {
  children: string;
  stagger?: number;
  align?: Side;
  variant?: "roll" | "fade";
  className?: string;
  style?: CSSProperties;
};

// Inline text has no computed width. Use the line box's scale to convert
// its painted width back to local CSS pixels, including inside a Phone or
// Camera. offsetWidth rounds away the fractions that keep a suffix still.
const rootWidthOf = (root: HTMLElement | null, mid: HTMLElement | null) => {
  if (!root || !mid) return 0;
  const height = Number.parseFloat(getComputedStyle(mid).height);
  const scale = height > 0 ? mid.getBoundingClientRect().height / height : 1;
  return root.getBoundingClientRect().width / (scale || 1);
};

const widthOf = (node: HTMLElement) => Number.parseFloat(getComputedStyle(node).width) || 0;

type View = {
  text: string;
  head: number;
  tail: number;
  old: string;
  key: number;
  numeric: boolean;
  widthBefore: number | null;
};

const settled = (text: string): View => ({
  text,
  head: 0,
  tail: 0,
  old: "",
  key: 0,
  numeric: true,
  widthBefore: null,
});

const isAsWideAs = (a: Element, b: Element) =>
  Math.abs(a.getBoundingClientRect().width - b.getBoundingClientRect().width) < 1;

function outermostWrapperOf(el: HTMLElement): HTMLElement {
  let box = el;
  while (box.parentElement?.childElementCount === 1 && isAsWideAs(box.parentElement, box))
    box = box.parentElement;
  return box;
}

function isPushedToRowEnd(box: HTMLElement, row: HTMLElement): boolean {
  const style = getComputedStyle(row);
  const { left, right } = box.getBoundingClientRect();
  const rowEnd =
    row.getBoundingClientRect().right -
    Number.parseFloat(style.paddingRight) -
    Number.parseFloat(style.borderRightWidth);
  const before = box.previousElementSibling;
  const slack = before
    ? left - before.getBoundingClientRect().right - (Number.parseFloat(style.columnGap) || 0)
    : 0;
  return Math.abs(rowEnd - right) < 1 && slack > 1;
}

function pinnedSideOf(el: HTMLElement): Side {
  if (/right|end/.test(getComputedStyle(el).textAlign)) return "end";
  const box = outermostWrapperOf(el);
  const parent = box.parentElement;
  if (!parent || box !== parent.lastElementChild) return "start";
  const { display, flexDirection, justifyContent } = getComputedStyle(parent);
  if (!display.includes("flex") || !flexDirection.startsWith("row")) return "start";
  return /space-between|flex-end|^end/.test(justifyContent) || isPushedToRowEnd(box, parent)
    ? "end"
    : "start";
}

const OLD_TEXT_GONE_MS = 700;
const CLOSE_AFTER_MS = 360;

function animateSwapWidth(
  el: HTMLElement,
  { start, widest, next }: Readonly<Record<"start" | "widest" | "next", number>>,
): (() => void) | undefined {
  el.style.transition = "none";
  el.style.width = `${start}px`;
  void el.offsetWidth;
  el.style.transition = "";
  el.style.width = `${widest}px`;
  if (widest === next) return undefined;
  const id = setTimeout(() => {
    el.style.width = `${next}px`;
  }, CLOSE_AFTER_MS);
  return () => clearTimeout(id);
}

export function Roll({
  children,
  stagger = 45,
  variant = "roll",
  align,
  className,
  style,
}: RollProps) {
  const motionOff = useMotionOff();
  const [view, setView] = useState(() => settled(children));
  const mid = useRef<HTMLSpanElement>(null);
  const root = useRef<HTMLSpanElement>(null);
  const [measuredSide, setMeasuredSide] = useState<Side>("start");
  const side = align ?? measuredSide;
  useLayoutEffect(() => {
    if (!align && root.current) setMeasuredSide(pinnedSideOf(root.current));
  }, [align]);
  if (motionOff && (view.key !== 0 || view.text !== children)) setView(settled(children));
  useEffect(() => {
    if (motionOff || view.text === children) return;
    const a = view.text;
    const b = children;
    let head = 0;
    while (head < a.length && head < b.length && a[head] === b[head]) head++;
    let tail = 0;
    while (
      tail < a.length - head &&
      tail < b.length - head &&
      a[a.length - 1 - tail] === b[b.length - 1 - tail]
    )
      tail++;
    const numeric = /^[\d.,$€£%+\-−\s]*$/.test(
      a.slice(head, a.length - tail) + b.slice(head, b.length - tail),
    );
    if (!numeric) {
      const space = (c: string | undefined) => c === undefined || /\s/.test(c);
      while (head > 0 && !space(b[head - 1]) && !space(b[head])) head--;
      while (tail > 0 && !space(b[b.length - tail - 1]) && !space(b[b.length - tail])) tail--;
    }
    setView({
      text: b,
      head,
      tail,
      old: a.slice(head, a.length - tail),
      key: view.key + 1,
      numeric,
      widthBefore: rootWidthOf(root.current, mid.current),
    });
  }, [children, motionOff, view.text, view.key]);
  useEffect(() => {
    if (!view.old) return;
    const key = view.key;
    const id = setTimeout(
      () => setView((v) => (v.key === key ? { ...v, old: "" } : v)),
      OLD_TEXT_GONE_MS,
    );
    return () => clearTimeout(id);
  }, [view.key, view.old]);
  useLayoutEffect(() => {
    const el = mid.current;
    const live = el?.querySelector<HTMLElement>("[data-live]");
    const out = el?.querySelector<HTMLElement>("[data-out]");
    if (!el || !live) return;
    if (motionOff || view.key === 0) {
      el.style.transition = "none";
      el.style.width = "";
      return;
    }
    const unchangedTextWidth = rootWidthOf(root.current, el) - widthOf(el);
    const oldWidth = out ? widthOf(out) : 0;
    const start =
      view.widthBefore === null ? oldWidth : Math.max(0, view.widthBefore - unchangedTextWidth);
    const next = widthOf(live);
    const widest = variant === "fade" ? next : Math.max(next, start, oldWidth);
    return animateSwapWidth(el, { start, widest, next });
  }, [view.key, view.widthBefore, motionOff, variant]);
  const { text, head, tail, old, key, numeric } = view;
  const now = text.slice(head, text.length - tail);
  const units = numeric ? [...now] : now.split(/(?<=\s)/);
  let live: ReactNode = now;
  if (key > 0 && variant === "fade") live = <span className="ss-roll__char">{now}</span>;
  else if (key > 0)
    live = units.map((c, i) => (
      <span key={i} className="ss-roll__char" style={{ animationDelay: `${110 + i * stagger}ms` }}>
        {c}
      </span>
    ));
  return (
    <span
      ref={root}
      className={`ss-roll${className ? ` ${className}` : ""}`}
      data-variant={variant}
      data-align={side}
      style={style}
    >
      {text.slice(0, head)}
      <span ref={mid} className="ss-roll__mid">
        {old && (
          <span key={`o${key}`} className="ss-roll__item" data-out>
            {old}
          </span>
        )}
        <span key={`n${key}`} className="ss-roll__item" data-live>
          {live}
        </span>
      </span>
      {text.slice(text.length - tail)}
    </span>
  );
}
