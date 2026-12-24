import type { IconSvgElement } from "@hugeicons/react";
import {
  Calendar01Icon,
  ChartColumnIcon,
  CreditCardIcon,
  DatabaseIcon,
  Delete02Icon,
  Home01Icon,
  LibraryIcon,
  Folder01Icon,
  PackageIcon,
  Settings01Icon,
  StarIcon,
} from "@hugeicons/core-free-icons";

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
