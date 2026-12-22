import { useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import "./skyline.css";

export default function Skyline() {
  const bridge = useRef<HTMLDivElement>(null);
  const { reduce } = useMotionPreference();

  useEffect(() => {
    const track = bridge.current;
    if (!track || reduce) return;

    let visible = false;
    const update = () => {
      track.toggleAttribute("data-running", visible && !document.hidden);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      update();
    });
    observer.observe(track);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      track.toggleAttribute("data-running", false);
    };
  }, [reduce]);

  return (
    <div className="akiba-panorama">
      <div className="akiba-bridge" ref={bridge} data-still={reduce || undefined} />
    </div>
  );
}
