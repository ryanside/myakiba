import type { MouseEvent, ReactNode } from "react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { focusMain } from "@/components/add/commit-toast";
import { buttonVariants } from "@/components/ui/button";

/** A toast's link to an Item, hidden while that Item's page shows. */
export function ViewItemLink({ externalId }: { readonly externalId: number }): ReactNode {
  const navigate = useNavigate();
  const isShown = useLocation({ select: ({ pathname }) => pathname === `/item/${externalId}` });
  if (isShown) return null;

  const destination = { to: "/item/$externalId", params: { externalId } } as const;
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
      View item
    </Link>
  );
}
