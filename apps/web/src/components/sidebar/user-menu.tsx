import type { IconComponent } from "@/lib/icons";
import { MonitorIcon } from "@/components/icons/monitor-icon";
import { LogOutIcon } from "@/components/icons/log-out-icon";
import { MoonIcon } from "@/components/icons/moon-icon";
import { PaletteIcon } from "@/components/icons/palette-icon";
import { SettingsIcon } from "@/components/icons/settings-icon";
import { SunIcon } from "@/components/icons/sun-icon";
import { UserIcon } from "@/components/icons/user-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { authClient, endSession } from "@/lib/auth-client";
import { Link } from "@tanstack/react-router";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { useTheme } from "next-themes";
import type { Session } from "@/lib/session";
import { showAuthFailure } from "@/components/auth/auth-failure-toast";
import { toast } from "@/components/ui/toast";
import { THEME_OPTIONS } from "@/lib/theme-options";
import type { ThemeValue } from "@/lib/theme-options";
import { cn } from "@/lib/utils";
import { Button } from "../ui/button";

const THEME_ICONS = {
  light: SunIcon,
  dark: MoonIcon,
  system: MonitorIcon,
} satisfies Record<ThemeValue, IconComponent>;

const ROW_CLASS_NAME = "h-8 gap-2 px-2";

export default function UserMenu({ session }: { session: NonNullable<Session> }) {
  const { theme, setTheme } = useTheme();

  const handleSignOut = async () => {
    const result = await endSession(() => authClient.signOut());
    if (result.isErr()) {
      showAuthFailure("Couldn't sign out", result.error);
      return;
    }
    toast.add({ type: "success", title: "Signed out successfully" });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        render={<Button variant="secondary" size="icon" />}
      >
        <Avatar>
          {session.user.image && (
            <AvatarImage
              src={session.user.image}
              alt=""
              className="transition-opacity duration-(--motion-hover) group-hover/button:opacity-80 group-aria-expanded/button:opacity-80"
            />
          )}
          <AvatarFallback>
            {session.user.username?.charAt(0).toUpperCase() || <UserIcon aria-hidden="true" />}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60" align="end" sideOffset={8}>
        {session.user.username ? (
          <>
            <div className={cn("flex items-center text-sm font-medium", ROW_CLASS_NAME)}>
              <span className="truncate">{session.user.username}</span>
            </div>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuLinkItem className={ROW_CLASS_NAME} render={<Link to="/settings" />}>
          <SettingsIcon className="text-muted-foreground" aria-hidden="true" />
          Settings
        </DropdownMenuLinkItem>
        <div className={cn("flex items-center text-sm", ROW_CLASS_NAME)}>
          <PaletteIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          Theme
          <DropdownMenuRadioGroup
            aria-label="Theme"
            className="-mr-1 ml-auto"
            value={theme ?? "system"}
            onValueChange={(value) => setTheme(value)}
          >
            {THEME_OPTIONS.map(({ value, label }) => {
              const ThemeIcon = THEME_ICONS[value];
              return (
                <DropdownMenuRadioItem key={value} value={value} label={label} aria-label={label}>
                  <ThemeIcon aria-hidden="true" />
                </DropdownMenuRadioItem>
              );
            })}
          </DropdownMenuRadioGroup>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem className={ROW_CLASS_NAME} onClick={handleSignOut}>
          <LogOutIcon className="text-muted-foreground" aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
