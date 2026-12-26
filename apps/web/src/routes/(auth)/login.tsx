import SignInForm from "@/components/auth/sign-in-form";
import { AuthLayout } from "@/components/auth/auth-layout";
import { VerifyEmailView } from "@/components/auth/verify-email-view";
import { createFileRoute, redirect } from "@tanstack/react-router";
import * as z from "zod";
import { useGoogleSignInError } from "@/hooks/use-google-sign-in-error";
import { resolvePostAuthRedirect } from "@/lib/auth-redirect-url";

const loginSearchSchema = z.object({
  view: z.literal("verify-email").optional(),
  email: z.email().optional(),
  redirect: z.string().optional(),
  /** Better Auth's code for a Google sign-in that failed, on the way back from Google. */
  error: z.coerce.string().optional(),
  /** The words that come with it, only so the page can drop them from its URL. */
  error_description: z.coerce.string().optional(),
});

export const Route = createFileRoute("/(auth)/login")({
  component: RouteComponent,
  validateSearch: loginSearchSchema,
  head: () => ({
    meta: [
      {
        name: "description",
        content: "login to your myakiba account",
      },
      {
        title: "Login - myakiba",
      },
    ],
  }),
  beforeLoad: async ({ context, search }) => {
    const { session } = await context.readSession();
    if (session) {
      throw redirect({
        href: resolvePostAuthRedirect(search.redirect),
      });
    }
  },
});

function RouteComponent() {
  const { view, email, redirect: searchRedirect, error } = Route.useSearch();
  useGoogleSignInError(error, "Couldn't sign in with Google");
  const redirectTo = resolvePostAuthRedirect(searchRedirect);

  if (view === "verify-email") {
    return (
      <AuthLayout>
        <VerifyEmailView email={email} redirectTo={redirectTo} />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout>
      <SignInForm redirectTo={redirectTo} />
    </AuthLayout>
  );
}
