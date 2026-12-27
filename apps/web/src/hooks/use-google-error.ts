import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "@/components/ui/toast";

export function useErrorTakenFromUrl(error: string | undefined) {
  const navigate = useNavigate();
  const [taken, setTaken] = useState(error);
  if (error !== undefined && error !== taken) setTaken(error);
  useEffect(() => {
    if (error === undefined) return;
    void navigate({
      to: ".",
      search: ({ error: _error, error_description: _text, forgotten: _forgotten, ...search }) =>
        search,
      replace: true,
    });
  }, [error, navigate]);
  return taken;
}

export function useGoogleSignInError(error: string | undefined, failureTitle: string) {
  useEffect(() => {
    if (error === undefined) return;
    toast.add({
      type: "error",
      title: error === "access_denied" ? "Google sign-in wasn't finished" : failureTitle,
    });
  }, [error, failureTitle]);
  useErrorTakenFromUrl(error);
}
