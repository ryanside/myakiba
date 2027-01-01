import type { SVGProps } from "react";

export function EyeIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="24"
      height="24"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M3 12c2-4.3 5.3-7 9-7s7 2.7 9 7c-2 4.3-5.3 7-9 7s-7-2.7-9-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
