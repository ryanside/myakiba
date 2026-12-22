import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { PIXEL } from "../backdrop/capsules/scene";
import type { Plan } from "./plan";
import { runShow } from "./show";
import type { Show } from "./show";

/** The machine's picture. It hands its show to the crank's button. */
export default function Cabinet({
  plan,
  hatch,
  onShow,
}: {
  readonly plan: Plan;
  readonly hatch: RefObject<HTMLElement | null>;
  readonly onShow: (show: Show | null) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { reduce } = useMotionPreference();

  useEffect(() => {
    if (!canvas.current || !hatch.current) return;
    const running = runShow(canvas.current, hatch.current, plan, reduce);
    onShow(running);
    return () => {
      onShow(null);
      running.stop();
    };
  }, [plan, hatch, onShow, reduce]);

  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="machine-picture"
      style={{ width: plan.width * PIXEL }}
    />
  );
}
