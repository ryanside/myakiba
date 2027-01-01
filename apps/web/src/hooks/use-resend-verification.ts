import { useEffect, useState } from "react";
import { useCaptcha } from "@/components/auth/captcha";
import { showAuthFailure } from "@/components/auth/auth-failure-toast";
import { toast } from "@/components/ui/toast";
import { authClient, decodeAuth } from "@/lib/auth-client";
import { getAuthRedirectUrl } from "@/lib/auth-redirect-url";

const RESEND_COOLDOWN_SECONDS = 60;

function useSecondsUntil(deadline: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null) return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= deadline) window.clearInterval(interval);
    };
    const interval = window.setInterval(tick, 1000);
    tick();
    return () => window.clearInterval(interval);
  }, [deadline]);
  return deadline === null ? 0 : Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function useResendVerification(email: string, returnTo: string) {
  const [resendAt, setResendAt] = useState<number | null>(null);
  const [isSending, setIsSending] = useState(false);
  const secondsLeft = useSecondsUntil(resendAt);
  const captcha = useCaptcha();

  const resend = async () => {
    setIsSending(true);
    const captchaToken = await captcha.takeToken();
    if (captchaToken === null) {
      setIsSending(false);
      return;
    }
    const sent = await decodeAuth(() =>
      authClient.sendVerificationEmail(
        { email, callbackURL: getAuthRedirectUrl(returnTo) },
        { headers: { "x-captcha-response": captchaToken } },
      ),
    );
    setIsSending(false);
    if (sent.isErr()) {
      const title = "Couldn't send verification email";
      if (sent.error.status === 429) {
        const description = "Already sent. Try again in a minute.";
        toast.add({ type: "error", title, description });
      } else {
        showAuthFailure(title, sent.error);
      }
      return;
    }
    setResendAt(Date.now() + RESEND_COOLDOWN_SECONDS * 1000);
    toast.add({ type: "success", title: "Verification email sent", description: email });
  };

  return { resend, isSending, isSent: resendAt !== null, secondsLeft, captcha } as const;
}
