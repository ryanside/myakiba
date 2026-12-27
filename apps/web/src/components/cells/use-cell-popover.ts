import { useState } from "react";

export function useCellPopover() {
  const [isOpen, setIsOpen] = useState(false);
  const ignoredWhileFadingOut =
    <Args extends readonly unknown[]>(act: (...args: Args) => Promise<void>) =>
    async (...args: Args): Promise<void> => {
      if (isOpen) await act(...args);
    };
  return { isOpen, setIsOpen, ignoredWhileFadingOut } as const;
}
