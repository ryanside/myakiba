import type { SVGProps } from "react";

export function FilterXIcon(props: SVGProps<SVGSVGElement>) {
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
      <path d="M5.17 5H16.83A1 1 0 0 1 17.59 6.65L13.12 11.86A.5.5 0 0 0 13 12.18V17A1 1 0 0 1 12 18H10A1 1 0 0 1 9 17V12.18A.5.5 0 0 0 8.88 11.86L4.41 6.65A1 1 0 0 1 5.17 5Z" />
      <path d="M17 17L21 21" />
      <path d="M21 17L17 21" />
    </svg>
  );
}
