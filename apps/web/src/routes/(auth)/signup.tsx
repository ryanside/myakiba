import SignUpForm from "@/components/auth/sign-up-form";
import { AuthLayout } from "@/components/auth/auth-layout";
import { createFileRoute, redirect } from "@tanstack/react-router";
import type { SearchSchemaInput } from "@tanstack/react-router";
import * as z from "zod";
import { useGoogleSignInError } from "@/hooks/use-google-error";
import { resolvePostAuthRedirect } from "@/lib/auth-redirect-url";
import { googleErrorSearch } from "@/lib/google-error-search";
import { readSearch } from "@/lib/read-search";

const signupSearchSchema = z.object({ redirect: z.string().optional(), ...googleErrorSearch });

export const Route = createFileRoute("/(auth)/signup")({
  component: RouteComponent,
  validateSearch: (search: z.input<typeof signupSearchSchema> & SearchSchemaInput) =>
    readSearch(signupSearchSchema, search),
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
