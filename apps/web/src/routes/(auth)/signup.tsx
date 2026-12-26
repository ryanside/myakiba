import SignUpForm from "@/components/auth/sign-up-form";
import { AuthLayout } from "@/components/auth/auth-layout";
import { createFileRoute, redirect } from "@tanstack/react-router";
import * as z from "zod";
import { useGoogleSignInError } from "@/hooks/use-google-sign-in-error";
import { resolvePostAuthRedirect } from "@/lib/auth-redirect-url";

export const Route = createFileRoute("/(auth)/signup")({
  component: RouteComponent,
  validateSearch: z.object({
    redirect: z.string().optional(),
    /** Better Auth's code for a Google sign-in that failed, on the way back from Google. */
    error: z.coerce.string().optional(),
    /** The words that come with it, only so the page can drop them from its URL. */
    error_description: z.coerce.string().optional(),
  }),
  head: () => ({
    meta: [
      {
        name: "description",
        content: "create your myakiba account",
      },
      {
        title: "Sign up - myakiba",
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
  const { redirect: searchRedirect, error } = Route.useSearch();
  useGoogleSignInError(error, "Couldn't sign up with Google");
  return (
    <AuthLayout>
      <SignUpForm redirectTo={resolvePostAuthRedirect(searchRedirect)} />
    </AuthLayout>
  );
}
