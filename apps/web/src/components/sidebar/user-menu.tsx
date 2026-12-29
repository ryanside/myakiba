import type { IconComponent } from "@/lib/icons";
import { MonitorIcon } from "@/components/icons/monitor-icon";
import { LogOutIcon } from "@/components/icons/log-out-icon";
import { MoonIcon } from "@/components/icons/moon-icon";
import { SettingsIcon } from "@/components/icons/settings-icon";
import { SunIcon } from "@/components/icons/sun-icon";
import { UserIcon } from "@/components/icons/user-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { authClient, endSession } from "@/lib/auth-client";
import { useNavigate } from "@tanstack/react-router";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { useTheme } from "next-themes";
import type { Session } from "@/lib/session";
import { toast } from "@/components/ui/toast";
import { THEME_OPTIONS } from "@/lib/theme-options";
import type { ThemeValue } from "@/lib/theme-options";
import { Button } from "../ui/button";

const THEME_ICONS = {
  light: SunIcon,
  dark: MoonIcon,
  system: MonitorIcon,
} satisfies Record<ThemeValue, IconComponent>;

export default function UserMenu({ session }: { session: NonNullable<Session> }) {
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();

  const handleSignOut = async () => {
    const result = await endSession(() => authClient.signOut());
    if (result.isErr()) {
      toast.add({
        type: "error",
        title: result.error.message || "Couldn't sign out. Try again.",
      });
      return;
    }
    toast.add({ type: "success", title: "Signed out successfully" });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        render={<Button variant="ghost" size="icon-lg" />}
      >
        <Avatar className="size-7">
          {session.user.image && <AvatarImage src={session.user.image} />}
          <AvatarFallback className="bg-linear-to-br from-background via-muted to-background">
            <UserIcon className="size-4" />
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60" align="start" sideOffset={8}>
        <div className="flex bg-linear-to-br from-background via-muted to-background rounded-inner outline outline-border items-center gap-2 px-2 py-1.5 text-sm">
          <span className="text-foreground text-sm font-medium">{session.user.username}</span>
        </div>
        <div className="py-2.5">
          <Tabs value={theme ?? "system"} onValueChange={(v) => setTheme(v)}>
            <TabsList className="w-full" aria-label="Theme">
              {THEME_OPTIONS.map(({ value, label }) => {
                const ThemeIcon = THEME_ICONS[value];
                return (
                  <TabsTrigger key={value} value={value} aria-label={label} className="flex-1">
                    <ThemeIcon className="size-4" aria-hidden="true" />
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </Tabs>
        </div>
        <DropdownMenuGroup>
          <DropdownMenuItem
            onClick={() => {
              navigate({ to: "/settings" });
            }}
          >
            <SettingsIcon aria-hidden="true" />
            Settings
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={handleSignOut}>
          <LogOutIcon aria-hidden="true" />
          Sign Out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
