import { toast } from "@/components/ui/toast";
import type { AuthRequestFailed } from "@/lib/errors/auth-request-failed";

export function showAuthFailure(title: string, { shown, statusText }: AuthRequestFailed) {
  toast.add({ type: "error", title, description: shown || statusText || undefined });
}
