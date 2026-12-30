import SignInForm from "@/components/auth/sign-in-form";
import { AuthLayout } from "@/components/auth/auth-layout";
import { VerifyEmailView } from "@/components/auth/verify-email-view";
import { createFileRoute, redirect } from "@tanstack/react-router";
import type { SearchSchemaInput } from "@tanstack/react-router";
import * as z from "zod";
import { useGoogleSignInError } from "@/hooks/use-google-error";
import { resolvePostAuthRedirect } from "@/lib/auth-redirect-url";
import { googleErrorSearch } from "@/lib/google-error-search";
import { readSearch } from "@/lib/read-search";

const loginSearchSchema = z.object({
  view: z.literal("verify-email").optional(),
  email: z.email().optional(),
  redirect: z.string().optional(),
  ...googleErrorSearch,
});

export const Route = createFileRoute("/(auth)/login")({
  component: RouteComponent,
  validateSearch: (search: z.input<typeof loginSearchSchema> & SearchSchemaInput) =>
    readSearch(loginSearchSchema, search),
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
    const isFailedLinkFromSettings = session && search.forgotten;
    if (isFailedLinkFromSettings) {
      throw redirect({ to: "/settings", search: { section: "account", error: search.error } });
    }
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
