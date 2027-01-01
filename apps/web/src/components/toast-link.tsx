import type { MouseEvent, ReactNode } from "react";
import { Link, useLocation, useNavigate, useRouter } from "@tanstack/react-router";
import type { NavigateOptions } from "@tanstack/react-router";
import { focusMain } from "@/components/add/commit-toast";
import { buttonVariants } from "@/components/ui/button";

export function ToastLink({
  destination,
  label,
}: {
  readonly destination: NavigateOptions;
  readonly label: string;
}): ReactNode {
  const navigate = useNavigate();
  const shownPath = useLocation({ select: ({ pathname }) => pathname });
  if (useRouter().buildLocation(destination).pathname === shownPath) return null;

  const open = async (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    await navigate(destination);
    focusMain();
  };
  return (
    <Link
      {...destination}
      onClick={open}
      className={buttonVariants({ variant: "outline", size: "sm", className: "shrink-0" })}
    >
      {label}
    </Link>
  );
}
