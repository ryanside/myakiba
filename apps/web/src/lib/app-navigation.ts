import type { IconComponent } from "@/lib/icons";
import { CalendarIcon } from "@/components/icons/calendar-icon";
import { BarChartIcon } from "@/components/icons/bar-chart-icon";
import { CreditCardIcon } from "@/components/icons/credit-card-icon";
import { DatabaseIcon } from "@/components/icons/database-icon";
import { TrashIcon } from "@/components/icons/trash-icon";
import { HomeIcon } from "@/components/icons/home-icon";
import { LibraryIcon } from "@/components/icons/library-icon";
import { FolderIcon } from "@/components/icons/folder-icon";
import { PackageIcon } from "@/components/icons/package-icon";
import { SettingsIcon } from "@/components/icons/settings-icon";
import { StarIcon } from "@/components/icons/star-icon";

export type AppNavigationItem = {
  readonly title: string;
  readonly to: string;
  readonly icon: IconComponent;
  readonly keywords: readonly string[];
};

export const APP_COMMAND_NAVIGATION_ITEMS = [
  { title: "Dashboard", to: "/dashboard", icon: HomeIcon, keywords: ["home", "overview"] },
  {
    title: "Analytics",
    to: "/analytics",
    icon: BarChartIcon,
    keywords: ["reports", "insights", "stats"],
  },
  {
    title: "Expenses",
    to: "/expenses",
    icon: CreditCardIcon,
    keywords: ["costs", "spending", "budget", "payments"],
  },
  { title: "Orders", to: "/orders", icon: PackageIcon, keywords: ["purchases", "order history"] },
  {
    title: "Collection",
    to: "/collection",
    icon: LibraryIcon,
    keywords: ["items", "figures", "owned"],
  },
  {
    title: "Wishlist",
    to: "/wishlist",
    icon: StarIcon,
    keywords: ["starred", "wanted", "planned"],
  },
  {
    title: "Lists",
    to: "/lists",
    icon: FolderIcon,
    keywords: ["folders", "groups", "organize"],
  },
  {
    title: "Item Database",
    to: "/items",
    icon: DatabaseIcon,
    keywords: ["database", "mfc", "figures", "goods", "media"],
  },
  {
    title: "Calendar",
    to: "/calendar",
    icon: CalendarIcon,
    keywords: ["releases", "schedule", "dates", "month"],
  },
  {
    title: "Trash",
    to: "/trash",
    icon: TrashIcon,
    keywords: ["deleted", "restore", "undo", "recover", "recycle bin"],
  },
  {
    title: "Settings",
    to: "/settings",
    icon: SettingsIcon,
    keywords: ["preferences", "account"],
  },
] as const satisfies readonly AppNavigationItem[];

export type AppNavigationTarget = (typeof APP_COMMAND_NAVIGATION_ITEMS)[number]["to"];
