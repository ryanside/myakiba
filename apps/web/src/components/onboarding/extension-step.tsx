import type { IconComponent } from "@/lib/icons";
import { AlertCircleIcon } from "@/components/icons/alert-circle-icon";
import { XCircleIcon } from "@/components/icons/x-circle-icon";
import { Loader3Icon } from "@/components/icons/loader-3-icon";
import { CheckIcon } from "@/components/icons/check-icon";
import { Button } from "@/components/ui/button";
import {
  ExtensionLink,
  ExtensionNotice,
  UPDATE_LINK,
  installLink,
  pickExtensionCopy,
} from "@/components/extension/extension-notice";
import type { ExtensionNoticeCopy } from "@/components/extension/extension-notice";
import { extensionAvailability } from "@/lib/extension-availability";
import { useExtensionStatus } from "@/lib/extension-gate";
import type { ExtensionStatus } from "@/lib/extension-bridge";
import { cn } from "@/lib/utils";

const STATUS_LINE = {
  checking: { icon: Loader3Icon, label: "Looking for the extension…", tone: "" },
  absent: { icon: XCircleIcon, label: "Not installed", tone: "text-muted-foreground" },
  outdated: { icon: AlertCircleIcon, label: "Update needed", tone: "text-warning-foreground" },
  ready: { icon: CheckIcon, label: "Extension connected", tone: "text-success-foreground" },
} as const satisfies Record<
  ExtensionStatus["kind"],
  { readonly icon: IconComponent; readonly label: string; readonly tone: string }
>;

export function ExtensionStep() {
  const status = useExtensionStatus();
  if (status.kind !== "absent") {
    return <InstallStatus status={status} link={status.kind === "outdated" ? UPDATE_LINK : null} />;
  }
  const availability = extensionAvailability();
  return availability.kind === "listed" ? (
    <InstallStatus status={status} link={installLink(availability)} />
  ) : (
    <ExtensionNotice copy={pickExtensionCopy(availability)} />
  );
}

function InstallStatus({
  status,
  link,
}: {
  readonly status: ExtensionStatus;
  readonly link: ExtensionNoticeCopy["link"];
}) {
  const line = STATUS_LINE[status.kind];
  const spinning = status.kind === "checking";

  return (
    <div className="flex flex-col gap-4 rounded-xl border p-4">
      <p className={cn("flex items-center gap-2 text-sm font-medium", line.tone)} role="status">
        <line.icon
          className={cn("size-4", spinning && "animate-spin motion-reduce:animate-none")}
        />
        {line.label}
      </p>
      {link ? (
        <div className="flex flex-wrap items-center gap-2">
          <ExtensionLink link={link} />
          <Button variant="outline" onClick={() => window.location.reload()}>
            Reload page
          </Button>
        </div>
      ) : null}
    </div>
  );
}
