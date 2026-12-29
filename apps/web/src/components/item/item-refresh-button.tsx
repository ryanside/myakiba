import type { ReactNode } from "react";
import { Loader3Icon } from "@/components/icons/loader-3-icon";
import { RefreshIcon } from "@/components/icons/refresh-icon";
import { Button } from "@/components/ui/button";
import { useExtensionGate } from "@/lib/extension-gate";
import { cn } from "@/lib/utils";

export function ItemRefreshButton({
  isPending,
  onRequest,
  disabled = false,
}: {
  readonly isPending: boolean;
  readonly onRequest: () => void;
  readonly disabled?: boolean;
}): ReactNode {
  const { checking, gate } = useExtensionGate();
  const busy = isPending || checking;
  const Icon = busy ? Loader3Icon : RefreshIcon;
  return (
    <Button
      variant="outline"
      disabled={disabled || isPending}
      aria-busy={checking || undefined}
      onClick={() => gate(onRequest)}
    >
      <Icon
        data-icon="inline-start"
        className={cn(busy && "animate-spin motion-reduce:animate-none")}
        aria-hidden="true"
      />
      {isPending ? "Requesting..." : "Refresh item details"}
    </Button>
  );
}
