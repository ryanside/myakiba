import { HugeiconsIcon } from "@hugeicons/react";
import Mail01Icon from "@hugeicons/core-free-icons/Mail01Icon";
import { createFileRoute } from "@tanstack/react-router";
import { authClient, decodeAuth } from "@/lib/auth-client";
import { useForm } from "@tanstack/react-form";
import { z } from "zod";
import { toast } from "@/components/ui/toast";
import { BackLink } from "@/components/ui/back-link";
import {
  StatusButton,
  loadingWhileSubmitting,
  useButtonStatus,
} from "@/components/ui/status-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Captcha, useCaptcha } from "@/components/auth/captcha";
import { useState } from "react";
import { AuthHeading } from "@/components/auth/auth-heading";
import { AuthLayout } from "@/components/auth/auth-layout";
import { getAuthRedirectUrl } from "@/lib/auth-redirect-url";
import { formSubmitHandler } from "@/lib/form-submit";

export const Route = createFileRoute("/(auth)/forgot-password")({
  component: RouteComponent,
});

function RouteComponent() {
  const [emailSent, setEmailSent] = useState(false);
  const [sentEmail, setSentEmail] = useState("");

  const { status, run } = useButtonStatus();
  const captcha = useCaptcha();
  const form = useForm({
    defaultValues: {
      email: "",
    },
    onSubmit: async ({ value }) => {
      const captchaToken = await captcha.takeToken();
      if (captchaToken === null) return;
      await handleForgotPassword(value.email, captchaToken);
    },
    validators: {
      onSubmit: z.object({
        email: z.email({ error: "Invalid email address" }),
      }),
    },
  });

  const handleForgotPassword = async (email: string, captchaToken: string) => {
    const requested = await run(
      () =>
        decodeAuth(() =>
          authClient.requestPasswordReset(
            { email, redirectTo: getAuthRedirectUrl("/reset-password") },
            { headers: { "x-captcha-response": captchaToken } },
          ),
        ),
      (result) => result.isOk(),
    );
    if (requested.isErr()) {
      toast.add({
        type: "error",
        title: requested.error.message || "Failed to send password reset email",
      });
      return;
    }
    setSentEmail(email);
    setEmailSent(true);
  };

  if (emailSent) {
    return (
      <AuthLayout>
        <div className="flex flex-col gap-6">
          <AuthHeading title="Check your email" />
          <div className="text-center space-y-4">
            <div className="mx-auto size-12 bg-green-100 dark:bg-green-900 rounded-full flex items-center justify-center">
              <HugeiconsIcon
                icon={Mail01Icon}
                className="size-6 text-green-600 dark:text-green-400"
              />
            </div>
            <p className="text-muted-foreground">
              We&apos;ve sent a password reset link to <br />
              <span className="font-medium text-foreground">{sentEmail}</span>
            </p>
            <p className="text-sm text-muted-foreground">
              Click the link in the email to reset your password. If you don&apos;t see the email,
              check your spam folder.
            </p>
          </div>
          <div className="flex justify-center">
            <BackLink to="/login" text="Back to Login" font="sans" />
          </div>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <div className="flex flex-col gap-6">
        <AuthHeading
          title="Forgot your password?"
          subtitle="Enter your email address and we'll send you a link to reset your password."
        />
        <form onSubmit={formSubmitHandler(form)} className="grid gap-4">
          <form.Field name="email">
            {(field) => (
              <div className="space-y-2">
                <Label htmlFor={field.name}>Email</Label>
                <Input
                  id={field.name}
                  name={field.name}
                  type="email"
                  autoComplete="email"
                  placeholder="your@email.com"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value)}
                />
                {field.state.meta.errors.map((error) => (
                  <p key={error?.message} className="text-red-500 text-sm">
                    {error?.message}
                  </p>
                ))}
              </div>
            )}
          </form.Field>

          <Captcha captcha={captcha} />

          <form.Subscribe>
            {(state) => (
              <StatusButton
                type="submit"
                className="w-full"
                status={loadingWhileSubmitting(status, state.isSubmitting)}
                disabled={!state.canSubmit}
              >
                Send Reset Link
              </StatusButton>
            )}
          </form.Subscribe>
        </form>
        <div className="text-center text-sm">
          Remember your password?{" "}
          <BackLink
            to="/login"
            text="Back to Login"
            font="sans"
            className="mx-0 inline-flex py-0 mb-0 align-baseline"
          />
        </div>
      </div>
    </AuthLayout>
  );
}
