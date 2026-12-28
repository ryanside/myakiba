import Alert02Icon from "@hugeicons/core-free-icons/Alert02Icon";
import Loading03Icon from "@hugeicons/core-free-icons/Loading03Icon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRouter } from "@tanstack/react-router";
import { useId, useRef, useState } from "react";
import { USERNAME_LENGTH } from "@/components/auth/username-length";
import { Input } from "@/components/ui/input";
import { StatusButton, useButtonStatus } from "@/components/ui/status-button";
import { toast } from "@/components/ui/toast";
import { useRead, useResourceMutation } from "@/data/client";
import { settings } from "@/data/resources/settings";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { User } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { SettingsGroup, SettingsGroupFooter } from "./settings-group";
import { SettingsRow } from "./settings-row";

type UsernameCheck =
  | { readonly kind: "unchanged" }
  | { readonly kind: "invalid"; readonly message: string }
  | { readonly kind: "checking" }
  | { readonly kind: "available" }
  | { readonly kind: "taken" }
  | { readonly kind: "failed"; readonly message: string };

function usernameProblem(username: string): string | null {
  const { min, max } = USERNAME_LENGTH;
  if (username.length < min) return `Use at least ${min} characters`;
  if (username.length > max) return `Use ${max} characters or fewer`;
  if (!/^[a-z0-9_.]+$/.test(username)) return "Use only letters, numbers, dots and underscores";
  return null;
}

function useDraftCheck(draft: string, saved: string): UsernameCheck {
  const settled = useDebouncedValue(draft, 400);
  const problem = usernameProblem(draft);
  const isChanged = draft !== saved;
  const availability = useRead(settings.usernameAvailability, draft, {
    enabled: isChanged && problem === null && settled === draft,
  });

  if (!isChanged) return { kind: "unchanged" };
  if (problem) return { kind: "invalid", message: problem };
  if (settled !== draft || availability.isPending) return { kind: "checking" };
  if (availability.isError) return { kind: "failed", message: availability.error.message };
  return availability.data ? { kind: "available" } : { kind: "taken" };
}

const CHECK_TEXT = {
  checking: { icon: Loading03Icon, text: "Checking…", tone: "text-muted-foreground" },
  available: { icon: Tick02Icon, text: "Available", tone: "text-success-foreground" },
  taken: { icon: Alert02Icon, text: "Taken", tone: "text-destructive" },
} as const;

function CheckMessage({ check }: { readonly check: UsernameCheck }) {
  if (check.kind === "unchanged") return null;
  if (check.kind === "invalid" || check.kind === "failed") {
    return <span className="text-muted-foreground">{check.message}</span>;
  }
  const { icon, text, tone } = CHECK_TEXT[check.kind];
  return (
    <span className={cn("inline-flex items-center gap-1", tone)}>
      <HugeiconsIcon
        icon={icon}
        className={cn("size-3.5", check.kind === "checking" && "animate-spin")}
        strokeWidth={2}
        aria-hidden="true"
      />
      {text}
    </span>
  );
}

export function Profile({ user }: { user: User }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const messageId = useId();
  const [saved, setSaved] = useState(user.username ?? "");
  const [draft, setDraft] = useState(saved);
  const [isSaving, setIsSaving] = useState(false);
  const { status, run } = useButtonStatus();
  const check = useDraftCheck(draft, saved);
  const updateUser = useResourceMutation(settings.updateUser);

  const save = async () => {
    const serverCanDecide = check.kind === "available" || check.kind === "failed";
    if (!serverCanDecide) {
      inputRef.current?.focus();
      return;
    }
    setIsSaving(true);
    const updated = await run(
      () => updateUser.run({ changes: { username: draft }, fallback: "Failed to update profile" }),
      (result) => result.isOk(),
    );
    setIsSaving(false);
    if (updated.isErr()) return;
    setSaved(draft);
    await router.invalidate();
    toast.add({ type: "success", title: "Profile updated successfully" });
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        return save();
      }}
    >
      <SettingsGroup title="Name">
        <SettingsRow
          setting="username"
          htmlFor={inputId}
          status={
            <span id={messageId} aria-live="polite" className="text-xs">
              <CheckMessage check={check} />
            </span>
          }
        >
          <Input
            ref={inputRef}
            id={inputId}
            name="username"
            value={draft}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={40}
            aria-describedby={messageId}
            aria-invalid={check.kind === "invalid" || check.kind === "taken" || undefined}
            onChange={(event) => setDraft(event.target.value.toLowerCase())}
            className="sm:w-64"
          />
        </SettingsRow>
        <SettingsGroupFooter>
          <StatusButton
            type="submit"
            status={status}
            successLabel="Saved"
            disabled={check.kind === "unchanged" || isSaving}
          >
            Save changes
          </StatusButton>
        </SettingsGroupFooter>
      </SettingsGroup>
    </form>
  );
}
