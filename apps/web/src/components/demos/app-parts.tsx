import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import { Bar } from "@/components/stageshow/kit";
import { ExpandIcon } from "@/lib/icons";
import { cn } from "@/lib/utils";
import "./app-parts.css";

/** One to four images as one tile. A demo's class gives it another size. */
export function Thumbs({
  images,
  className,
}: {
  readonly images: readonly string[];
  readonly className?: string;
}) {
  const shown = images.slice(0, 4);
  return (
    <span className={cn("mk-app-thumbs", className)} data-count={shown.length}>
      {shown.map((src) => (
        <img key={src} src={src} alt="" draggable={false} />
      ))}
    </span>
  );
}

export function OrderTitle({
  title,
  images,
}: {
  readonly title: string;
  readonly images: readonly string[];
}) {
  return (
    <span className="mk-app-order">
      <Thumbs images={images} />
      <span className="mk-app-order-title">{title}</span>
    </span>
  );
}

export function StatusDot({ status }: { readonly status: string }) {
  return <span className="mk-app-dot" data-status={status} />;
}

export function StatusValue({
  status,
  children = status,
}: {
  readonly status: string;
  readonly children?: ReactNode;
}) {
  return (
    <span className="mk-app-status">
      <StatusDot status={status} />
      {children}
    </span>
  );
}

export function Paid({ paid }: { readonly paid: boolean }) {
  return (
    <span className="mk-app-cell mk-app-paid">
      <span className="mk-app-check" data-checked={paid || undefined}>
        {paid ? <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2} /> : null}
      </span>
    </span>
  );
}

export function Expand({ open }: { readonly open?: boolean }) {
  return (
    <span className="mk-app-expand" data-open={open || undefined}>
      <HugeiconsIcon icon={ExpandIcon} size={16} strokeWidth={1.5} />
    </span>
  );
}

export function Sidebar() {
  return (
    <aside className="mk-app-sidebar">
      <Bar w={84} h={12} r={3} tone={4} />
      {[[52, 64, 70, 58], [46, 74, 54, 66, 60], [52]].map((group, g) => (
        <div key={g}>
          <Bar w={40} h={5} tone={2} />
          {group.map((w, i) => (
            <Bar key={i} w={w} h={7} tone={g === 1 && i === 1 ? 4 : 2} />
          ))}
        </div>
      ))}
    </aside>
  );
}
