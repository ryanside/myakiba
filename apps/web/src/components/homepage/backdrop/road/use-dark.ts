import { useSyncExternalStore } from "react";

function watchTheme(onChange: () => void): () => void {
  const themes = new MutationObserver(onChange);
  themes.observe(document.documentElement, { attributeFilter: ["class"] });
  return () => themes.disconnect();
}

const isDark = () => document.documentElement.classList.contains("dark");

export const useDark = (): boolean => useSyncExternalStore(watchTheme, isDark, () => true);
