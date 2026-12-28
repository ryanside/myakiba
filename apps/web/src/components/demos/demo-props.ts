import { useTheme } from "next-themes";
import type { Theme } from "@/components/stageshow/kit";

export interface DemoProps {
  readonly theme: Theme;
}

export function useDemoTheme(): "light" | "dark" {
  const { resolvedTheme } = useTheme();
  return resolvedTheme === "light" ? "light" : "dark";
}
