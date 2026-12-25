import type { IconSvgElement } from "@hugeicons/react";
import Calendar01Icon from "@hugeicons/core-free-icons/Calendar01Icon";
import ChartColumnIcon from "@hugeicons/core-free-icons/ChartColumnIcon";
import CreditCardIcon from "@hugeicons/core-free-icons/CreditCardIcon";
import DatabaseIcon from "@hugeicons/core-free-icons/DatabaseIcon";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import Home01Icon from "@hugeicons/core-free-icons/Home01Icon";
import LibraryIcon from "@hugeicons/core-free-icons/LibraryIcon";
import Folder01Icon from "@hugeicons/core-free-icons/Folder01Icon";
import PackageIcon from "@hugeicons/core-free-icons/PackageIcon";
import Settings01Icon from "@hugeicons/core-free-icons/Settings01Icon";
import StarIcon from "@hugeicons/core-free-icons/StarIcon";

export type AppNavigationTarget =
  | "/dashboard"
  | "/analytics"
  | "/expenses"
  | "/orders"
  | "/collection"
  | "/wishlist"
  | "/lists"
  | "/items"
  | "/calendar"
  | "/trash"
  | "/settings";

export type AppNavigationItem = {
  readonly title: string;
  readonly to: AppNavigationTarget;
  readonly icon: IconSvgElement;
  readonly keywords: readonly string[];
};

const APP_PRIMARY_NAVIGATION_ITEMS = [
  { title: "Dashboard", to: "/dashboard", icon: Home01Icon, keywords: ["home", "overview"] },
  {
    title: "Analytics",
    to: "/analytics",
    icon: ChartColumnIcon,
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
    icon: Folder01Icon,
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
    icon: Calendar01Icon,
    keywords: ["releases", "schedule", "dates", "month"],
  },
  {
    title: "Trash",
    to: "/trash",
    icon: Delete02Icon,
    keywords: ["deleted", "restore", "undo", "recover", "recycle bin"],
  },
] as const satisfies readonly AppNavigationItem[];

export const APP_COMMAND_NAVIGATION_ITEMS = [
  ...APP_PRIMARY_NAVIGATION_ITEMS,
  {
    title: "Settings",
    to: "/settings",
    icon: Settings01Icon,
    keywords: ["preferences", "account"],
  },
] as const satisfies readonly AppNavigationItem[];
