import { Turnstile } from "@marsidev/react-turnstile";
import { useTheme } from "next-themes";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { env } from "@myakiba/env/web";
import { cn } from "@/lib/utils";

type CaptchaState =
  | { readonly kind: "checking" }
  | { readonly kind: "interactive" }
  | { readonly kind: "ready"; readonly token: string }
  | { readonly kind: "failed" };

const checking = (): CaptchaState => ({ kind: "checking" });
const FAILED: CaptchaState = { kind: "failed" };
const CHECK_LIMIT_MS = 15_000;

export function useCaptcha() {
  const current = useRef<CaptchaState>(checking());
  const waiter = useRef<((token: string | null) => void) | null>(null);
  const [state, setState] = useState<CaptchaState>(checking);
  const [waiting, setWaiting] = useState(false);
  const [challenge, setChallenge] = useState(0);

  const enter = (next: CaptchaState) => {
    current.current = next;
    setState(next);
  };

  const spend = (token: string) => {
    enter(checking());
    setChallenge((count) => count + 1);
    return token;
  };

  const settle = (next: CaptchaState) => {
    enter(next);
    const resolve = waiter.current;
    if (!resolve || (next.kind !== "ready" && next.kind !== "failed")) return;
    waiter.current = null;
    setWaiting(false);
    resolve(next.kind === "ready" ? spend(next.token) : null);
  };

  const leaveInteractive = () => {
    if (current.current.kind === "interactive") enter(checking());
  };

  const giveUp = useEffectEvent(() => settle(FAILED));
  useEffect(() => {
    if (state.kind !== "checking") return;
    const limit = setTimeout(giveUp, CHECK_LIMIT_MS);
    return () => clearTimeout(limit);
  }, [state]);

  const takeToken = (): Promise<string | null> => {
    const now = current.current;
    if (now.kind === "ready") return Promise.resolve(spend(now.token));
    if (now.kind === "failed") return Promise.resolve(null);
    setWaiting(true);
    return new Promise((resolve) => {
      waiter.current = resolve;
    });
  };

  return { takeToken, state, waiting, challenge, settle, leaveInteractive } as const;
}

type CaptchaHandle = ReturnType<typeof useCaptcha>;

function noticeFor({ state, waiting }: CaptchaHandle) {
  if (state.kind === "failed") {
    return "We couldn't run the browser check. Reload the page, or pause any ad or content blocker for this site, then try again.";
  }
  if (!waiting) return null;
  return state.kind === "interactive"
    ? "Complete the check above to continue."
    : "Checking your browser…";
}

export function Captcha({ captcha }: { readonly captcha: CaptchaHandle }) {
  const { resolvedTheme } = useTheme();
  const { settle, leaveInteractive } = captcha;
  const fail = () => settle(FAILED);
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      <Turnstile
        key={captcha.challenge}
        className="justify-self-center"
        siteKey={env.VITE_TURNSTILE_SITE_KEY}
        onSuccess={(token) => settle({ kind: "ready", token })}
        onExpire={() => settle(checking())}
        onBeforeInteractive={() => settle({ kind: "interactive" })}
        onAfterInteractive={leaveInteractive}
        onTimeout={leaveInteractive}
        onError={fail}
        onUnsupported={fail}
        scriptOptions={{ onError: fail }}
        options={{
          size: "flexible",
          theme: resolvedTheme === "dark" ? "dark" : "light",
          appearance: "interaction-only",
          refreshExpired: "auto",
          refreshTimeout: "auto",
        }}
      />
      {/* Mounted while empty so screen readers track the live region; sr-only keeps it out of the layout. */}
      <p
        role="status"
        className={cn(
          "text-sm empty:sr-only",
          captcha.state.kind === "failed" ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {noticeFor(captcha)}
      </p>
    </div>
  );
}
