import type { BackdropProps } from "./backdrop";
import { Arrival } from "./train/arrival";
import { CrossingLine } from "./train/crossing-line";

export default function Backdrop({ place }: BackdropProps) {
  return place === "hero" ? <CrossingLine /> : <Arrival />;
}
