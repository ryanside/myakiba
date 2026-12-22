import { FramedScreen } from "@/components/homepage/framed-screen";
import type { ShowcaseScreenName } from "@/components/showcase/screens";

/** One whole page of the app in its window. A scene finds it by `data-app-window`. */
export function PageWindow({ name }: { readonly name: ShowcaseScreenName }) {
  return (
    <div
      data-app-window
      className="rounded-2xl bg-background p-1.5 ring-1 ring-foreground/10 md:rounded-[1.375rem] md:p-2 dark:bg-neutral-900 dark:ring-white/12"
    >
      <div className="home-window home-page-window rounded-[0.625rem] md:rounded-[0.875rem]">
        <FramedScreen name={name} className="home-page-screen" />
      </div>
    </div>
  );
}
