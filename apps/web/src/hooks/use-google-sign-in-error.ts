import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { toast } from "@/components/ui/toast";

/**
 * Says that a Google sign-in started on this page failed, and takes the error out of the URL.
 * Better Auth sends the person back with its code in `?error=`, `access_denied` for Cancel.
 */
export function useGoogleSignInError(error: string | undefined, failureTitle: string) {
  const navigate = useNavigate();
  useEffect(() => {
    if (error === undefined) return;
    toast.add({
      type: "error",
      title: error === "access_denied" ? "Google sign-in wasn't finished" : failureTitle,
    });
    void navigate({
      to: ".",
      search: ({ error: _error, ...search }) => search,
      replace: true,
    });
  }, [error, failureTitle, navigate]);
}
