import Alert02Icon from "@hugeicons/core-free-icons/Alert02Icon";
import { HugeiconsIcon } from "@hugeicons/react";
import { StatusButton } from "@/components/ui/status-button";
import { useOutOfDateReads } from "@/data/out-of-date";

/** Stands in the app's top bar, so it moves nothing on the page. */
export function OutOfDateSign(): React.JSX.Element {
  const { state, retry } = useOutOfDateReads();
  const isShown = state !== "none";
  return (
    <div className="ml-auto flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
      {isShown ? (
        <HugeiconsIcon
          icon={Alert02Icon}
          className="size-4 shrink-0 text-warning-foreground min-[22.5rem]:max-sm:hidden"
          aria-hidden="true"
        />
      ) : null}
      <p role="status" className="min-w-0 text-balance max-[22.5rem]:sr-only">
        {isShown ? "May be out of date" : null}
      </p>
      {isShown ? (
        <StatusButton
          status={state === "retrying" ? "loading" : "idle"}
          variant="outline"
          size="xs"
          onClick={retry}
        >
          Try again
        </StatusButton>
      ) : null}
    </div>
  );
}
