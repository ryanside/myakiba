import { cn } from "@/lib/utils";
import { Loader3Icon } from "@/components/icons/loader-3-icon";

function Spinner({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <Loader3Icon
      role="status"
      aria-label="Loading"
      className={cn("size-4 animate-spin", className)}
      {...props}
    />
  );
}

export { Spinner };
