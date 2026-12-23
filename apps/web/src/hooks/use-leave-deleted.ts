import { useLocation, useNavigate, useRouter } from "@tanstack/react-router";

/**
 * Leaves a deleted record's page for `to`, unless the user is already on another page, or on the
 * way to one, when the answer comes.
 */
export function useLeaveDeleted(to: "/orders" | "/lists") {
  const router = useRouter();
  const navigate = useNavigate();
  const deletedAt = useLocation({ select: ({ pathname }) => pathname });
  return async () => {
    if (router.latestLocation.pathname === deletedAt) await navigate({ to });
  };
}
