import { createContext, useContext } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";

export const StillContext = createContext(false);

export function useReducedMotion() {
  const still = useContext(StillContext);
  const { reduce } = useMotionPreference();
  return still || reduce;
}
