import type { SVGProps } from "react";

export function FilterIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="24"
      height="24"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="currentColor"
      {...props}
    >
      <path d="M6.17 4H17.83Q18.42 4 18.91 4.32Q19.4 4.63 19.65 5.16Q19.89 5.7 19.81 6.28Q19.73 6.86 19.35 7.3L15.07 12.29Q15 12.37 15 12.48V19Q15 19.83 14.41 20.41Q13.83 21 13 21H11Q10.17 21 9.59 20.41Q9 19.83 9 19V12.48Q9 12.37 8.93 12.29L4.65 7.3Q4.27 6.86 4.19 6.28Q4.11 5.7 4.35 5.16Q4.6 4.63 5.09 4.32Q5.58 4 6.17 4Z" />
    </svg>
  );
}
