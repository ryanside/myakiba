import type { SVGProps } from "react";

export function EyeOffIcon(props: SVGProps<SVGSVGElement>) {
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
      <path d="M13.24 18.9C12.83 18.97 12.42 19 12 19C8.3 19 5 16.3 3 12C3.36 11.23 3.76 10.51 4.19 9.85M4.19 9.85C4.77 8.97 5.42 8.19 6.12 7.53M10.76 5.1C11.17 5.03 11.58 5 12 5C15.7 5 19 7.7 21 12C20.64 12.77 20.24 13.49 19.81 14.15M16.3 17.71C15.34 18.31 14.31 18.72 13.24 18.9" />
      <path d="M10.07 11.48C10.02 11.65 10 11.82 10 12C10 13.1 10.9 14 12 14C12.18 14 12.35 13.98 12.52 13.93" />
      <path d="M3 3L21 21" />
    </svg>
  );
}
