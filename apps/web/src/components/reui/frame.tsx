import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const frameVariants = cva(
  [
    "relative flex flex-col gap-0 p-0 rounded-(--frame-radius)",
    "[--frame-radius:var(--radius-2xl)]",
    "[--frame-panel-bg:transparent]",
    "*:[[data-slot=frame-panel]+[data-slot=frame-panel]]:mt-0.5",
    "[--frame-panel-p:--spacing(3)] [--frame-panel-header-px:--spacing(3)] [--frame-panel-header-py:--spacing(2)]",
  ],
  {
    variants: {
      variant: {
        default: "-mx-(--frame-panel-p) rounded-none",
        ghost: "",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Frame({
  className,
  variant,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof frameVariants>) {
  return <div className={cn(frameVariants({ variant }), className)} data-slot="frame" {...props} />;
}

function FramePanel({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "relative grow overflow-hidden rounded-(--frame-radius) bg-(--frame-panel-bg) p-(--frame-panel-p)",
        className,
      )}
      data-slot="frame-panel"
      {...props}
    />
  );
}

function FrameHeader({ className, ...props }: React.ComponentProps<"header">) {
  return (
    <header
      className={cn(
        "flex flex-col px-(--frame-panel-header-px) py-(--frame-panel-header-py)",
        className,
      )}
      data-slot="frame-panel-header"
      {...props}
    />
  );
}

function FrameTitle({ className, children, ...props }: React.ComponentProps<"h2">) {
  return (
    <h2 className={cn("text-sm font-medium", className)} data-slot="frame-panel-title" {...props}>
      {children}
    </h2>
  );
}

export { Frame, FramePanel, FrameHeader, FrameTitle };
