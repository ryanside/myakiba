import type { SVGProps } from "react";

export function FilterIcon(props: SVGProps<SVGSVGElement>) {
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
      <path d="M6.17 5H17.83A1 1 0 0 1 18.59 6.65L14.12 11.86A.5.5 0 0 0 14 12.18V19A1 1 0 0 1 13 20H11A1 1 0 0 1 10 19V12.18A.5.5 0 0 0 9.88 11.86L5.41 6.65A1 1 0 0 1 6.17 5Z" />
    </svg>
  );
}
