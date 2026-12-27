import { useLayoutEffect, useEffect, useEffectEvent, useRef, useState } from "react";
import type { HTMLAttributes } from "react";
import { useReducedMotion } from "../reduced-motion";
import "./count.css";

export interface CountProps extends HTMLAttributes<HTMLSpanElement> {
  value: number;
  format?: (n: number) => string;
  duration?: number;
}

const STRIP = [..."012345678901234567890123456789"];
const MIDDLE = 10;
const STAGGER = 45;

const unitOf = (text: string) => {
  const [, head = text, unit = ""] = /^(.*\d)([^\d\s.,]+)$/.exec(text) ?? [];
  return { head, unit };
};

const digitsFromRight = (text: string) => {
  const out: number[] = [];
  for (let i = text.length - 1; i >= 0; i--) {
    const c = text[i];
    if (c !== undefined && c >= "0" && c <= "9") out.push(Number(c));
  }
  return out;
};

const wholeNumber = (n: number) => Math.round(n).toLocaleString("en-US");

type Strips = { idx: number[]; homing: boolean };

export function Count({
  value,
  format = wholeNumber,
  duration = 700,
  className,
  style,
  ...rest
}: CountProps) {
  const reduced = useReducedMotion();
  const el = useRef<HTMLSpanElement>(null);
  const text = format(value);
  const { head, unit } = unitOf(text);
  const chars = [...head];
  const digits = digitsFromRight(text);
  const [strips, setStrips] = useState<Strips>(() => ({
    idx: digits.map((d) => MIDDLE + d),
    homing: false,
  }));
  const shown = useRef({ text, value, idx: strips.idx });

  useLayoutEffect(() => {
    const node = el.current;
    if (!node) return;
    const prev = shown.current;
    if (prev.text === text) return;
    const instant = reduced || duration <= 0 || !!node.closest("[data-instant], [data-offscreen]");
    const before = digitsFromRight(prev.text);
    const up = value >= prev.value;
    const next = digitsFromRight(text).map((d, c) => {
      const was = before[c];
      const at = prev.idx[c];
      if (was === undefined || at === undefined || instant) return MIDDLE + d;
      if (was === d) return at;
      return up ? at + ((d - was + 10) % 10) : at - ((was - d + 10) % 10);
    });
    if (instant) node.dataset.snap = "";
    else delete node.dataset.snap;
    if (!instant) {
      // Settle the old transforms in the browser first, so the new ones transition
      for (const strip of node.querySelectorAll<HTMLElement>(".ss-count__strip"))
        void getComputedStyle(strip).transform;
      node.dataset.rolling = "";
    }
    shown.current = { text, value, idx: next };
    setStrips({ idx: shown.current.idx, homing: false });
  }, [text, value, reduced, duration]);

  const landed = useEffectEvent(() => duration + STAGGER * digits.length + 60);
  const goHome = useEffectEvent((node: HTMLSpanElement) => {
    node.dataset.snap = "";
    const home = digits.map((d) => MIDDLE + d);
    shown.current.idx = home;
    setStrips({ idx: home, homing: true });
    delete node.dataset.rolling;
  });
  useEffect(() => {
    const node = el.current;
    if (!node || strips.homing || !("rolling" in node.dataset)) return;
    const id = window.setTimeout(() => goHome(node), landed());
    return () => window.clearTimeout(id);
  }, [strips]);

  useLayoutEffect(() => {
    const node = el.current;
    if (!node || !strips.homing) return;
    for (const strip of node.querySelectorAll<HTMLElement>(".ss-count__strip"))
      void getComputedStyle(strip).transform;
    delete node.dataset.snap;
  }, [strips]);

  let fromRight = digits.length;
  return (
    <span
      {...rest}
      ref={el}
      className={`ss-count${className ? ` ${className}` : ""}`}
      style={style}
      aria-label={text}
    >
      {chars.map((c, i) => {
        if (c < "0" || c > "9")
          return (
            <span key={`s${i}-${c}`} className="ss-count__char" aria-hidden>
              {c}
            </span>
          );
        const column = --fromRight;
        const at = strips.idx[column] ?? MIDDLE + Number(c);
        return (
          <span key={`d${column}`} className="ss-count__digit" data-crop aria-hidden>
            <span
              className="ss-count__strip"
              style={{
                transform: `translateY(${-at}em)`,
                transitionDuration: `${duration}ms`,
                transitionDelay: `${column * STAGGER}ms`,
              }}
            >
              {STRIP.map((n, k) => (
                <span key={k}>{n}</span>
              ))}
            </span>
          </span>
        );
      })}
      {unit && (
        <span className="ss-count__unit" aria-hidden>
          {unit}
        </span>
      )}
    </span>
  );
}
