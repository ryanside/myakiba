import type { ReactNode } from "react";
import Loading03Icon from "@hugeicons/core-free-icons/Loading03Icon";
import Refresh01Icon from "@hugeicons/core-free-icons/Refresh01Icon";
import { HugeiconsIcon } from "@hugeicons/react";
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
  return (
    <Button
      variant="outline"
      disabled={disabled || isPending}
      aria-busy={checking || undefined}
      onClick={() => gate(onRequest)}
    >
      <HugeiconsIcon
        icon={busy ? Loading03Icon : Refresh01Icon}
        data-icon="inline-start"
        className={cn(busy && "animate-spin motion-reduce:animate-none")}
        aria-hidden="true"
      />
      {isPending ? "Requesting..." : "Refresh item details"}
    </Button>
  );
}
