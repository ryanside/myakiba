import { GoogleIcon } from "@/components/auth/google-icon";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { authClient, decodeAuth } from "@/lib/auth-client";
import { getAuthRedirectUrl } from "@/lib/auth-redirect-url";

type GoogleSignInProps = {
  readonly redirectTo: string;
  /** What the toast says when Google sign-in fails without a reason of its own. */
  readonly failureTitle: string;
};

export function GoogleSignIn({ redirectTo, failureTitle }: GoogleSignInProps) {
  const handleGoogleAuth = async () => {
    const started = await decodeAuth(() =>
      authClient.signIn.social({
        provider: "google",
        callbackURL: getAuthRedirectUrl(redirectTo),
        errorCallbackURL: window.location.href,
      }),
    );
    if (started.isErr()) {
      toast.add({
        type: "error",
        title: started.error.message || started.error.statusText || failureTitle,
      });
    }
  };

  return (
    <>
      <Button
        variant="outline"
        size="lg"
        type="button"
        className="w-full"
        onClick={handleGoogleAuth}
      >
        <GoogleIcon />
        Continue with Google
      </Button>

      <div className="after:border-border relative text-center text-sm after:absolute after:inset-0 after:top-1/2 after:z-0 after:flex after:items-center after:border-t">
        <span className="bg-background text-muted-foreground relative z-10 px-2">or</span>
      </div>
    </>
  );
}
