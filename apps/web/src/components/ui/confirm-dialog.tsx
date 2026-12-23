import * as React from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import type { IconSvgElement } from "@hugeicons/react";
import { AlertCircleIcon } from "@hugeicons/core-free-icons";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { Result } from "better-result";
import { StatusButton, closesOnSuccess, useButtonStatus } from "@/components/ui/status-button";
import { reportDefect } from "@/lib/as-panic";
import { cn } from "@/lib/utils";

type ButtonVariant = React.ComponentProps<typeof Button>["variant"];
type AccentTone = { readonly bg: string; readonly fg: string };

interface ConfirmDialogProps {
  readonly renderTrigger?: React.ReactElement;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly title: React.ReactNode;
  readonly description?: React.ReactNode;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly variant?: ButtonVariant;
  readonly icon?: IconSvgElement;
  /** Resolves Ok to close the dialog, or Err to keep it open once it has said why. It never rejects. */
  readonly onConfirm: () => Promise<Result<unknown, unknown>>;
  readonly disabled?: boolean;
  /** What takes focus once it closes, for a dialog whose trigger may be gone by then. */
  readonly finalFocus?: React.ComponentProps<typeof DialogContent>["finalFocus"];
}

const ACCENT_BY_VARIANT = {
  default: { bg: "bg-primary/10", fg: "text-primary" },
  destructive: { bg: "bg-destructive/10", fg: "text-destructive" },
  outline: { bg: "bg-muted", fg: "text-foreground" },
  secondary: { bg: "bg-secondary/20", fg: "text-secondary-foreground" },
  ghost: { bg: "bg-muted", fg: "text-foreground" },
  link: { bg: "bg-primary/10", fg: "text-primary" },
} satisfies Record<NonNullable<ButtonVariant>, AccentTone>;

export function ConfirmDialog({
  renderTrigger,
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  variant = "destructive",
  icon = AlertCircleIcon,
  onConfirm,
  disabled = false,
  finalFocus,
}: ConfirmDialogProps): React.ReactElement {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const { status, run } = useButtonStatus();
  const isSubmitting = status === "loading";

  const isControlled = open !== undefined;
  const actualOpen = isControlled ? open : internalOpen;
  const accent = ACCENT_BY_VARIANT[variant ?? "destructive"];

  const closeDialog = (): void => {
    if (!isControlled) setInternalOpen(false);
    onOpenChange?.(false);
  };

  const handleOpenChange = (next: boolean): void => {
    if (isSubmitting && !next) return;
    if (!isControlled) setInternalOpen(next);
    onOpenChange?.(next);
  };

  const handleConfirm = async (): Promise<void> => {
    try {
      const confirmed = await run(onConfirm, closesOnSuccess);
      if (confirmed.isOk()) closeDialog();
    } catch (error) {
      // onConfirm never rejects, so a rejection is a defect. Keep this dialog open for another attempt.
      reportDefect(error);
    }
  };

  return (
    <Dialog open={actualOpen} onOpenChange={handleOpenChange}>
      {renderTrigger ? <DialogTrigger render={renderTrigger} /> : null}
      {actualOpen ? (
        <DialogContent className="sm:max-w-sm" showCloseButton={false} finalFocus={finalFocus}>
          <div className="flex items-start gap-3 py-1">
            <div
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-full",
                accent.bg,
              )}
            >
              <HugeiconsIcon icon={icon} strokeWidth={2} className={cn("size-5", accent.fg)} />
            </div>
            <div className="flex flex-col justify-center gap-1 wrap-anywhere">
              <DialogTitle className="text-sm font-medium">{title}</DialogTitle>
              {description ? (
                <DialogDescription className="text-muted-foreground text-sm">
                  {description}
                </DialogDescription>
              ) : null}
            </div>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" />} disabled={isSubmitting}>
              {cancelLabel}
            </DialogClose>
            <StatusButton
              variant={variant}
              status={status}
              disabled={disabled}
              onClick={() => {
                void handleConfirm();
              }}
            >
              {confirmLabel}
            </StatusButton>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
