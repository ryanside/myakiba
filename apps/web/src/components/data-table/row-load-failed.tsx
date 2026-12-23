import { Button } from "@/components/ui/button";

/** Stands in for a row or tile that failed to load. */
export function RowLoadFailed({
  message,
  onRetry,
}: {
  readonly message: string;
  readonly onRetry: () => Promise<void>;
}): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
      {message}
      <Button type="button" variant="outline" size="xs" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}
