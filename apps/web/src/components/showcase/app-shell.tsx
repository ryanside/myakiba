import type { ReactNode } from "react";
import Add01Icon from "@hugeicons/core-free-icons/Add01Icon";
import PanelLeftIcon from "@hugeicons/core-free-icons/PanelLeftIcon";
import SearchIcon from "@hugeicons/core-free-icons/Search01Icon";
import UserIcon from "@hugeicons/core-free-icons/UserIcon";
import { HugeiconsIcon } from "@hugeicons/react";
import { ActiveDot } from "@/components/active-dot";
import { MyAkibaLogo } from "@/components/myakiba-logo";
import { buttonVariants } from "@/components/ui/button";
import { getPageBackground } from "@/lib/page-background";
import { cn } from "@/lib/utils";

// The app sidebar's links, as `components/sidebar/app-sidebar.tsx` lists them.
const NAV_GROUPS = [
  { label: "Overview", items: ["Dashboard", "Calendar", "Analytics", "Expenses"] },
  {
    label: "Library",
    items: ["Collection", "Orders", "Wishlist", "Lists", "Item Database", "Trash"],
  },
  { label: "Account", items: ["Settings"] },
] as const;

const FOOTER_LINKS = ["Changelog", "Discord", "GitHub"] as const;

const MENU_BUTTON =
  "flex w-full items-center gap-2 overflow-hidden rounded-md text-left [&>span:last-child]:truncate";

function Sidebar() {
  return (
    <div className="flex h-full w-56 shrink-0 flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex flex-col gap-2 px-3 pt-4 pb-2">
        <div className="flex h-9 w-fit items-center overflow-hidden rounded-md px-2">
          <MyAkibaLogo size="full" className="my-0 h-[1.125rem] w-[5.75rem]" />
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="flex w-full min-w-0 flex-col py-2">
            <div className="group-label flex h-6 shrink-0 items-center px-2">{group.label}</div>
            {group.items.map((title) => {
              const active = title === "Dashboard";
              return (
                <div
                  key={title}
                  className={cn(
                    MENU_BUTTON,
                    "h-8 px-2 py-2 text-sm text-muted-foreground",
                    active && "font-medium text-foreground",
                  )}
                >
                  <span>{title}</span>
                  {active ? <ActiveDot /> : null}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-1 px-5 pt-2 pb-5">
        <span className="w-fit rounded-md text-left text-[0.8125rem] text-muted-foreground">
          Getting started
        </span>
        <div className="flex flex-col">
          {FOOTER_LINKS.map((title) => (
            <div
              key={title}
              className={cn(MENU_BUTTON, "h-7 px-0 py-2 text-[0.8125rem] text-muted-foreground")}
            >
              {title}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Header() {
  return (
    <div className="flex h-14 shrink-0 items-center justify-between gap-3 px-8">
      <div className="flex min-w-0 items-center gap-2">
        <span className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "-ml-1 size-7")}>
          <HugeiconsIcon icon={PanelLeftIcon} />
        </span>
        <span className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-7")}>
          <HugeiconsIcon icon={SearchIcon} />
        </span>
      </div>
      <div className="flex items-center gap-2">
        <span className={buttonVariants({ variant: "default", size: "icon" })}>
          <HugeiconsIcon icon={Add01Icon} strokeWidth={2} />
        </span>
        <span className={buttonVariants({ variant: "ghost", size: "icon-lg" })}>
          <span className="relative flex size-7 shrink-0 rounded-full after:absolute after:inset-0 after:rounded-full after:border after:border-border after:mix-blend-darken dark:after:mix-blend-lighten">
            <span className="flex size-full items-center justify-center rounded-full bg-muted bg-linear-to-br from-background via-muted to-background text-sm text-muted-foreground">
              <HugeiconsIcon icon={UserIcon} className="size-4" />
            </span>
          </span>
        </span>
      </div>
    </div>
  );
}

/**
 * The app's frame around the Dashboard, as it shows on a desktop window with the sidebar open:
 * sidebar, header and the page's background picture.
 */
export function AppShell({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex h-full w-full">
      <Sidebar />
      <div className="page-background-surface relative flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
        {/* Pinned at its desktop height: the class alone grows on a narrow page. */}
        <div className="page-background" style={{ height: 120 }}>
          <img src={getPageBackground("/dashboard")} alt="" />
        </div>
        <Header />
        <div className="w-full min-w-0 px-8 pt-4 pb-12">{children}</div>
      </div>
    </div>
  );
}
