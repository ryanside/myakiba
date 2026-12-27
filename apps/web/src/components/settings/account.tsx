import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import { HugeiconsIcon } from "@hugeicons/react";
import type { DateFormat } from "@myakiba/contracts/shared/types";
import { useForm } from "@tanstack/react-form";
import { Link, getRouteApi, useLocation } from "@tanstack/react-router";
import { useState } from "react";
import * as z from "zod";
import { GoogleIcon } from "@/components/auth/google-icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  StatusButton,
  closesOnSuccess,
  formSubmitStatus,
  useButtonStatus,
} from "@/components/ui/status-button";
import { toast } from "@/components/ui/toast";
import { useRead, useResourceMutation } from "@/data/client";
import { Captcha } from "@/components/auth/captcha";
import { useErrorInUrl } from "@/hooks/use-google-error";
import { useResendVerification } from "@/hooks/use-resend-verification";
import { settings } from "@/data/resources/settings";
import { authClient, decodeAuth } from "@/lib/auth-client";
import type { User } from "@/lib/auth-client";
import { getAuthRedirectUrl } from "@/lib/auth-redirect-url";
import { formSubmitHandler } from "@/lib/form-submit";
import { cn } from "@/lib/utils";
import { DeleteAccount } from "./delete-account";
import { Devices } from "./devices";
import { SettingsGroup } from "./settings-group";
import { settingAnchor } from "./settings-registry";
import { SettingsRow } from "./settings-row";
import { RETURN_TO_ACCOUNT, signInAgain } from "./sign-in-again";

const MIN_PASSWORD_LENGTH = 8;
const MIN_PASSWORD_MESSAGE = `Use at least ${MIN_PASSWORD_LENGTH} characters`;

const settingsRoute = getRouteApi("/(app)/settings");

// Better Auth sends a failed Google link back with one of these codes in `?error=`.
const LINK_ERRORS = new Map([
  ["email_does_not_match", "That Google account uses a different email address."],
  [
    "account_already_linked_to_different_user",
    "That Google account is connected to another myakiba account.",
  ],
]);

// It sends a failed verification link back with one of these, in the same place.
const EMAIL_ERRORS = new Map([
  ["TOKEN_EXPIRED", "That link has expired. Send a new email."],
  ["INVALID_TOKEN", "That link doesn't work. Send a new email."],
  ["USER_NOT_FOUND", "That link doesn't work. Send a new email."],
]);

export function Account({ user }: { readonly user: User }) {
  const error = useErrorInUrl(settingsRoute.useSearch({ select: (search) => search.error }));
  const emailProblem = error === undefined ? undefined : EMAIL_ERRORS.get(error);
  const devices = useRead(settings.devices);
  const isLinked = useLocation({
    select: ({ hash }) => hash === settingAnchor("delete-account"),
  });
  const canShowDanger = isLinked || !devices.isLoading;
  const [hasShownDanger, setHasShownDanger] = useState(canShowDanger);
  if (canShowDanger && !hasShownDanger) setHasShownDanger(true);
  return (
    <>
      <SettingsGroup title="Sign-in">
        <EmailRow
          email={user.email}
          isVerified={user.emailVerified}
          problem={user.emailVerified ? undefined : emailProblem}
        />
        <PasswordRow />
        <GoogleRow linkError={emailProblem === undefined ? error : undefined} />
      </SettingsGroup>
      <SettingsGroup title="Devices">
        <Devices
          // Better Auth types additional fields as strings, and the server only stores these enums.
          dateFormat={user.dateFormat as DateFormat}
        />
      </SettingsGroup>
      {/* Nobody knows how many devices will show, so what is under them waits for them,
          unless a link leads there. Once shown it stays, so a later read closes no open dialog. */}
      {canShowDanger || hasShownDanger ? (
        <SettingsGroup title="Danger zone">
          <DeleteAccount />
        </SettingsGroup>
      ) : null}
    </>
  );
}

const STATUS_TONES = {
  positive: "text-success-foreground",
  muted: "text-muted-foreground",
  warning: "text-warning-foreground",
} as const;

function StatusText({
  tone,
  children,
}: {
  readonly tone: keyof typeof STATUS_TONES;
  readonly children: React.ReactNode;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-xs", STATUS_TONES[tone])}>
      {tone === "positive" ? (
        <HugeiconsIcon icon={Tick02Icon} className="size-3.5" strokeWidth={2} aria-hidden="true" />
      ) : null}
      {children}
    </span>
  );
}

function RowProblem({ children }: { readonly children: string }) {
  return (
    <p role="alert" className="text-pretty text-[13px] text-muted-foreground sm:text-right">
      {children}
    </p>
  );
}

function EmailRow({
  email,
  isVerified,
  problem,
}: {
  readonly email: string;
  readonly isVerified: boolean;
  readonly problem: string | undefined;
}) {
  const { resend, isSending, isSent, secondsLeft, captcha } = useResendVerification(
    email,
    RETURN_TO_ACCOUNT,
  );

  return (
    <SettingsRow
      setting="email"
      status={isVerified ? null : <StatusText tone="warning">Not verified</StatusText>}
    >
      <span className="text-sm [overflow-wrap:anywhere] sm:text-right">{email}</span>
      {isVerified ? null : (
        <Button
          variant="outline"
          size="sm"
          disabled={isSending || secondsLeft > 0}
          onClick={resend}
        >
          {secondsLeft > 0 ? `Resend in ${secondsLeft}s` : "Resend verification email"}
        </Button>
      )}
      {isVerified ? null : <Captcha captcha={captcha} />}
      {problem && !isSent ? <RowProblem>{problem}</RowProblem> : null}
    </SettingsRow>
  );
}

function PasswordRow() {
  const { data, isPending, isLoadingError } = useRead(settings.accountType);

  if (isPending || isLoadingError) {
    return (
      <SettingsRow
        setting="password"
        inline
        status={
          isLoadingError ? (
            <StatusText tone="muted">Couldn’t check</StatusText>
          ) : (
            <Skeleton className="h-4 w-9" />
          )
        }
      >
        <Button variant="outline" size="sm" disabled>
          Change password
        </Button>
      </SettingsRow>
    );
  }

  if (!data.hasCredentialAccount) {
    return (
      <SettingsRow setting="password" inline status={<StatusText tone="muted">Not set</StatusText>}>
        <Button
          variant="outline"
          size="sm"
          render={<Link to="/forgot-password" />}
          nativeButton={false}
        >
          Set a password
        </Button>
      </SettingsRow>
    );
  }

  return (
    <SettingsRow setting="password" inline status={<StatusText tone="positive">Set</StatusText>}>
      <ChangePasswordDialog />
    </SettingsRow>
  );
}

const PASSWORD_FIELDS = [
  { name: "currentPassword", label: "Current password", autoComplete: "current-password" },
  { name: "newPassword", label: "New password", autoComplete: "new-password" },
  { name: "confirmPassword", label: "Confirm new password", autoComplete: "new-password" },
] as const;

function ChangePasswordDialog() {
  const [open, setOpen] = useState(false);
  const { status, run } = useButtonStatus();
  const changePassword = useResourceMutation(settings.changePassword, {
    onSaved: () => {
      setOpen(false);
      form.reset();
    },
  });
  const form = useForm({
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
    validators: {
      onSubmit: z
        .object({
          currentPassword: z.string().min(1, "Enter your current password"),
          newPassword: z.string().min(MIN_PASSWORD_LENGTH, MIN_PASSWORD_MESSAGE),
          confirmPassword: z.string(),
        })
        .refine((value) => value.newPassword === value.confirmPassword, {
          message: "The new passwords don't match",
          path: ["confirmPassword"],
        }),
    },
    onSubmit: async ({ value, formApi }) => {
      const changed = await run(() => changePassword.run(value), closesOnSuccess);
      if (changed.isErr()) {
        const message = changed.error.message;
        formApi.setFieldMeta("currentPassword", (meta) => ({
          ...meta,
          errorMap: { onSubmit: message },
        }));
      }
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) form.reset();
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>Change password</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
          <DialogDescription>
            Your other devices will be signed out. This one stays signed in.
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={formSubmitHandler(form)} className="flex flex-col gap-4">
          {PASSWORD_FIELDS.map(({ name, label, autoComplete }) => (
            <form.Field key={name} name={name}>
              {(field) => (
                <div className="flex flex-col gap-2">
                  <Label htmlFor={field.name}>{label}</Label>
                  <Input
                    id={field.name}
                    name={field.name}
                    type="password"
                    autoComplete={autoComplete}
                    value={field.state.value}
                    aria-invalid={field.state.meta.errors.length > 0 || undefined}
                    onBlur={field.handleBlur}
                    onChange={(event) => field.handleChange(event.target.value)}
                  />
                  <FieldError errors={field.state.meta.errors} />
                </div>
              )}
            </form.Field>
          ))}
          <DialogFooter>
            <form.Subscribe selector={(state) => state.isSubmitting}>
              {(isSubmitting) => (
                <StatusButton type="submit" status={formSubmitStatus(status, isSubmitting)}>
                  Change password
                </StatusButton>
              )}
            </form.Subscribe>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function showFreshSignInToast() {
  const toastId = toast.add({
    type: "info",
    title: "Sign in again to disconnect Google",
    description: "myakiba asks for a sign-in from the last day before removing a sign-in method.",
    actionProps: {
      children: "Sign in again",
      onClick() {
        toast.close(toastId);
        return signInAgain();
      },
    },
  });
}

function GoogleRow({ linkError }: { readonly linkError: string | undefined }) {
  const { data: accounts, isPending, isLoadingError } = useRead(settings.linkedAccounts);
  const [isConnecting, setIsConnecting] = useState(false);
  const unlink = useResourceMutation(settings.unlinkGoogle, {
    onSaved: (_input, result) => {
      if (result.kind === "needs-fresh-sign-in") showFreshSignInToast();
    },
  });
  const google = accounts?.find((account) => account.providerId === "google");
  // An error that came while Google was connected says nothing about it once it is disconnected.
  const [wasConnected, setWasConnected] = useState(false);
  if (google && !wasConnected) setWasConnected(true);
  const isOnlyMethod = google !== undefined && accounts?.length === 1;
  const linkProblem =
    linkError && !wasConnected
      ? (LINK_ERRORS.get(linkError) ?? "Google wasn't connected. Try again.")
      : null;

  // On success Better Auth sends the browser to Google, so the button stays busy until the page goes.
  const connect = async () => {
    setIsConnecting(true);
    const linked = await decodeAuth(() =>
      authClient.linkSocial({
        provider: "google",
        callbackURL: getAuthRedirectUrl(RETURN_TO_ACCOUNT),
        errorCallbackURL: getAuthRedirectUrl(RETURN_TO_ACCOUNT),
      }),
    );
    if (linked.isErr()) {
      setIsConnecting(false);
      toast.add({
        type: "error",
        title: linked.error.message || "Couldn't connect Google",
      });
    }
  };

  let control: React.ReactNode = (
    <Button
      variant="outline"
      size="sm"
      disabled={isPending || isLoadingError || isConnecting}
      onClick={connect}
    >
      <GoogleIcon />
      Connect
    </Button>
  );
  if (isOnlyMethod) {
    control = (
      <span className="text-[13px] text-muted-foreground">Set a password to disconnect</span>
    );
  } else if (google) {
    control = (
      <Button
        variant="outline"
        size="sm"
        disabled={unlink.isPending}
        onClick={() => unlink.run(google.id)}
      >
        Disconnect
      </Button>
    );
  }

  let status: React.ReactNode = null;
  if (google) status = <StatusText tone="positive">Connected</StatusText>;
  else if (linkProblem) status = <StatusText tone="warning">Couldn’t connect</StatusText>;

  return (
    <SettingsRow setting="google" inline={!linkProblem} status={status}>
      {control}
      {linkProblem ? <RowProblem>{linkProblem}</RowProblem> : null}
    </SettingsRow>
  );
}
