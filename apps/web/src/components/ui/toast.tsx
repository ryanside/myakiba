import * as React from "react";
import { Toast as ToastPrimitive } from "@base-ui/react/toast";

import { cn } from "@/lib/utils";
import { Z_INDEX } from "@/lib/z-index";
import { Button } from "@/components/ui/button";
import { HugeiconsIcon } from "@hugeicons/react";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import CheckmarkCircle02Icon from "@hugeicons/core-free-icons/CheckmarkCircle02Icon";
import InformationCircleIcon from "@hugeicons/core-free-icons/InformationCircleIcon";
import Alert02Icon from "@hugeicons/core-free-icons/Alert02Icon";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import MultiplicationSignCircleIcon from "@hugeicons/core-free-icons/MultiplicationSignCircleIcon";
import Loading03Icon from "@hugeicons/core-free-icons/Loading03Icon";

const baseToast = ToastPrimitive.createToastManager();

function isText(value: React.ReactNode): value is string {
  return typeof value === "string";
}

const toast: typeof baseToast = {
  ...baseToast,
  add: (options) => {
    if (options.type !== "error") return baseToast.add(options);

    const { title, description } = options;
    const isPlainText = isText(title) && (description === undefined || isText(description));
    const id =
      options.id ?? (isPlainText ? `error:${JSON.stringify([title, description])}` : undefined);
    // Close before adding, so Base UI removes the ending toast with this id and puts the new one in front. An in-place update would keep its old place.
    if (id !== undefined) baseToast.close(id);

    return baseToast.add({ ...options, id, timeout: options.timeout ?? 0 });
  },
};
const DEFAULT_TOAST_ACTION_RENDER = <Button variant="outline" size="sm" />;
const PRIMARY_TOAST_ACTION_RENDER = <Button size="sm" />;
const DEFAULT_TOAST_CLOSE_RENDER = <Button variant="ghost" size="icon-sm" />;

function ToastProvider({ ...props }: ToastPrimitive.Provider.Props) {
  return <ToastPrimitive.Provider {...props} />;
}

function ToastPortal({ ...props }: ToastPrimitive.Portal.Props) {
  return <ToastPrimitive.Portal data-slot="toast-portal" {...props} />;
}

function ToastViewport({ className, ...props }: ToastPrimitive.Viewport.Props) {
  return (
    <ToastPrimitive.Viewport
      data-slot="toast-viewport"
      className={cn(
        "pointer-events-none fixed inset-x-4 top-4 mx-auto w-auto max-w-sm outline-none sm:w-full",
        // F6 focuses this viewport, which has no height of its own, so its toasts show the focus.
        "focus-visible:**:data-[slot=toast]:border-ring focus-visible:**:data-[slot=toast]:ring-2 focus-visible:**:data-[slot=toast]:ring-ring",
        className,
      )}
      style={{ zIndex: Z_INDEX.toast }}
      {...props}
    />
  );
}

function Toast({ className, swipeDirection = "up", ...props }: ToastPrimitive.Root.Props) {
  return (
    <ToastPrimitive.Root
      data-slot="toast"
      swipeDirection={swipeDirection}
      className={cn(
        "group/toast pointer-events-auto absolute inset-x-0 top-0 z-[calc(1000-var(--toast-index))] mx-auto w-full origin-top rounded-2xl border bg-popover text-popover-foreground shadow-lg will-change-transform outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring",
        "[--gap:0.75rem] [--height:var(--toast-frontmost-height,var(--toast-height))] [--offset-y:calc(var(--toast-offset-y)+calc(var(--toast-index)*var(--gap))+var(--toast-swipe-movement-y))] [--peek:0.75rem] [--scale:calc(max(0,1-(var(--toast-index)*0.1)))] [--shrink:calc(1-var(--scale))]",
        "h-(--height) [transform:translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)+(var(--toast-index)*var(--peek))+(var(--shrink)*var(--height))))_scale(var(--scale))] toast-motion",
        "after:absolute after:bottom-full after:left-0 after:h-[calc(var(--gap)+1px)] after:w-full after:content-['']",
        "data-expanded:h-(--toast-height) data-expanded:[transform:translateX(var(--toast-swipe-movement-x))_translateY(var(--offset-y))]",
        "data-limited:opacity-0 data-starting-style:[transform:translateY(var(--toast-from))]",
        "[&[data-ending-style]:not([data-limited]):not([data-swipe-direction])]:[transform:translateY(var(--toast-from))]",
        "data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]",
        "data-ending-style:data-[swipe-direction=left]:[transform:translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]",
        "data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",
        "data-ending-style:data-[swipe-direction=up]:[transform:translateY(calc(var(--toast-swipe-movement-y)-150%))]",
        "data-expanded:data-ending-style:data-[swipe-direction=down]:[transform:translateY(calc(var(--toast-swipe-movement-y)+150%))]",
        "data-expanded:data-ending-style:data-[swipe-direction=left]:[transform:translateX(calc(var(--toast-swipe-movement-x)-150%))_translateY(var(--offset-y))]",
        "data-expanded:data-ending-style:data-[swipe-direction=right]:[transform:translateX(calc(var(--toast-swipe-movement-x)+150%))_translateY(var(--offset-y))]",
        "data-expanded:data-ending-style:data-[swipe-direction=up]:[transform:translateY(calc(var(--toast-swipe-movement-y)-150%))]",
        className,
      )}
      {...props}
    />
  );
}

function ToastContent({ className, ...props }: ToastPrimitive.Content.Props) {
  return (
    <ToastPrimitive.Content
      data-slot="toast-content"
      className={cn(
        "flex h-full items-center gap-3 overflow-hidden p-4 transition-opacity duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] data-behind:opacity-0 data-expanded:opacity-100",
        className,
      )}
      {...props}
    />
  );
}

function ToastTitle({ className, ...props }: ToastPrimitive.Title.Props) {
  return (
    <ToastPrimitive.Title
      data-slot="toast-title"
      className={cn("text-sm font-medium", className)}
      {...props}
    />
  );
}

function ToastDescription({ className, ...props }: ToastPrimitive.Description.Props) {
  return (
    <ToastPrimitive.Description
      data-slot="toast-description"
      className={cn(
        "text-sm [overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

function ToastAction({
  className,
  render = DEFAULT_TOAST_ACTION_RENDER,
  ...props
}: ToastPrimitive.Action.Props) {
  return (
    <ToastPrimitive.Action
      data-slot="toast-action"
      render={render}
      className={cn("shrink-0", className)}
      {...props}
    />
  );
}

function ToastClose({
  className,
  children,
  render = DEFAULT_TOAST_CLOSE_RENDER,
  ...props
}: ToastPrimitive.Close.Props) {
  return (
    <ToastPrimitive.Close
      data-slot="toast-close"
      aria-label="Close toast"
      // The primitive hides Close from assistive technology, though Tab still reaches it.
      aria-hidden={false}
      render={render}
      className={cn(
        "relative shrink-0 text-muted-foreground after:absolute after:-inset-2 after:content-[''] hover:text-foreground",
        className,
      )}
      {...props}
    >
      {children ?? <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />}
    </ToastPrimitive.Close>
  );
}

function ToastIcon({ type }: { type: string | undefined }) {
  let icon: React.ReactNode = null;

  if (type === "success") {
    icon = (
      <HugeiconsIcon
        icon={CheckmarkCircle02Icon}
        strokeWidth={2}
        aria-hidden="true"
        className="text-success"
      />
    );
  }

  if (type === "info") {
    icon = (
      <HugeiconsIcon
        icon={InformationCircleIcon}
        strokeWidth={2}
        aria-hidden="true"
        className="text-info"
      />
    );
  }

  if (type === "warning") {
    icon = (
      <HugeiconsIcon
        icon={Alert02Icon}
        strokeWidth={2}
        aria-hidden="true"
        className="text-warning"
      />
    );
  }

  if (type === "error") {
    icon = (
      <HugeiconsIcon
        icon={MultiplicationSignCircleIcon}
        strokeWidth={2}
        className="text-destructive"
        aria-hidden="true"
      />
    );
  }

  if (type === "trash") {
    icon = <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" />;
  }

  if (type === "loading") {
    icon = (
      <HugeiconsIcon
        icon={Loading03Icon}
        strokeWidth={2}
        className="animate-spin"
        aria-hidden="true"
      />
    );
  }

  if (!icon) {
    return null;
  }

  return (
    <span
      data-slot="toast-icon"
      className="shrink-0 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4"
    >
      {icon}
    </span>
  );
}

/** Optional extras a toast can carry in its `data`. */
type ToastExtras = {
  /** Shown in place of the type's icon, beside the title. */
  readonly media?: React.ReactNode;
  readonly primaryAction?: true;
  readonly link?: React.ReactNode;
  readonly secondaryActions?: readonly { readonly label: string; readonly onClick: () => void }[];
};

function ToastList() {
  const { toasts } = ToastPrimitive.useToastManager();

  return toasts.map((toastItem) => {
    const { media, primaryAction, secondaryActions = [], link }: ToastExtras = toastItem.data ?? {};
    return (
      <Toast key={toastItem.id} toast={toastItem}>
        <ToastContent className={media ? "p-3" : undefined}>
          {media ?? <ToastIcon type={toastItem.type} />}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <ToastTitle />
            <ToastDescription
              className={cn(media && "line-clamp-3 text-xs", primaryAction && "line-clamp-2")}
            />
            {secondaryActions.length > 0 ? (
              <div className="flex flex-wrap gap-x-3">
                {secondaryActions.map(({ label, onClick }) => (
                  <Button
                    key={label}
                    variant="link"
                    size="sm"
                    className="px-0"
                    onClick={() => onClick()}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>
          {link ?? <ToastAction render={primaryAction && PRIMARY_TOAST_ACTION_RENDER} />}
          <ToastClose />
        </ToastContent>
      </Toast>
    );
  });
}

function Toaster({ children, toastManager = toast, ...props }: ToastPrimitive.Provider.Props) {
  return (
    <ToastProvider toastManager={toastManager} {...props}>
      {children}
      <ToastPortal>
        <ToastViewport>
          <ToastList />
        </ToastViewport>
      </ToastPortal>
    </ToastProvider>
  );
}

const createToastManager = ToastPrimitive.createToastManager;
const useToastManager = ToastPrimitive.useToastManager;

export {
  Toaster,
  Toast,
  ToastAction,
  ToastClose,
  ToastContent,
  ToastDescription,
  ToastPortal,
  ToastProvider,
  ToastTitle,
  ToastViewport,
  createToastManager,
  toast,
  useToastManager,
  type ToastExtras,
};
