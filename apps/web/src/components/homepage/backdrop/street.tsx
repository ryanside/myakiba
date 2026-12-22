import type { BackdropProps } from "./backdrop";

export default function Backdrop({ place }: BackdropProps) {
  return <div data-place={place} />;
}
