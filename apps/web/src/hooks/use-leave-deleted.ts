import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";

export function useLeaveDeleted(to: "/orders" | "/lists") {
  const router = useRouter();
  const navigate = useNavigate();
  const deletedAt = useLocation({ select: ({ pathname }) => pathname });
  return async () => {
    if (router.latestLocation.pathname === deletedAt) await navigate({ to });
  };
}
