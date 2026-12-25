// The package ships a file per icon but types only for its index.
declare module "@hugeicons/core-free-icons/*" {
  import type { IconSvgElement } from "@hugeicons/react";

  const icon: IconSvgElement;
  export default icon;
}
