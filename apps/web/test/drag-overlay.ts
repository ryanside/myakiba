export function dragOverlayBox(element: HTMLElement | null): DOMRect | undefined {
  if (element?.style.position !== "fixed") return undefined;
  const { left, top, width, height, transform } = element.style;
  const [, x = "0", y = "0"] = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/u.exec(transform) ?? [];
  return DOMRect.fromRect({
    x: Number.parseFloat(left) + Number(x),
    y: Number.parseFloat(top) + Number(y),
    width: Number.parseFloat(width),
    height: Number.parseFloat(height),
  });
}
