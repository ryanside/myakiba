import analyticsDark from "@/assets/homepage/item-analytics-dark.webp";
import analyticsLight from "@/assets/homepage/item-analytics-light.webp";
import collectionDark from "@/assets/homepage/item-collection-dark.webp";
import collectionLight from "@/assets/homepage/item-collection-light.webp";
import expensesDark from "@/assets/homepage/item-expenses-dark.webp";
import expensesLight from "@/assets/homepage/item-expenses-light.webp";
import howItWorksDark from "@/assets/homepage/item-how-it-works-dark.webp";
import howItWorksLight from "@/assets/homepage/item-how-it-works-light.webp";
import moreDark from "@/assets/homepage/item-more-dark.webp";
import moreLight from "@/assets/homepage/item-more-light.webp";
import ordersDark from "@/assets/homepage/item-orders-dark.webp";
import ordersLight from "@/assets/homepage/item-orders-light.webp";
import releasesDark from "@/assets/homepage/item-releases-dark.webp";
import releasesLight from "@/assets/homepage/item-releases-light.webp";

type Item = { readonly dark: string; readonly light: string; readonly height: number };

/** Each picture is 320 wide. `scripts/shelf-pictures.ts` makes them. */
const WIDTH = 320;
const ITEMS: ReadonlyMap<string, Item> = new Map([
  ["how-it-works", { dark: howItWorksDark, light: howItWorksLight, height: 352 }],
  ["collection", { dark: collectionDark, light: collectionLight, height: 373 }],
  ["orders", { dark: ordersDark, light: ordersLight, height: 217 }],
  ["expenses", { dark: expensesDark, light: expensesLight, height: 353 }],
  ["releases", { dark: releasesDark, light: releasesLight, height: 375 }],
  ["analytics", { dark: analyticsDark, light: analyticsLight, height: 228 }],
  ["more", { dark: moreDark, light: moreLight, height: 374 }],
]);

/** The chapter's item, standing on its first tile, on windows too narrow for the turntable.
    A browser skips a lazy picture that is not displayed, so each reader loads one theme's or none. */
export function HeadingItem({ chapter }: { readonly chapter: string }) {
  const item = ITEMS.get(chapter);
  if (!item) return null;
  const size = { width: WIDTH, height: item.height, loading: "lazy" } as const;
  return (
    <div className="-mb-7 w-[5.75rem] shrink-0 self-end md:-mb-10 md:w-32 lg:hidden">
      <img src={item.light} alt="" {...size} className="h-auto w-full dark:hidden" />
      <img src={item.dark} alt="" {...size} className="hidden h-auto w-full dark:block" />
    </div>
  );
}
