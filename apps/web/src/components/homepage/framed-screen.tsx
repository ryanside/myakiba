import { lazy, Suspense } from "react";
import { useNear } from "@/components/homepage/demos";
import type { ShowcaseScreenName } from "@/components/showcase/screens";

const HomeScreen = lazy(() => import("@/components/homepage/screens"));

export function ScreenPlaceholder() {
  return <div className="aspect-[1440/900] w-full bg-background" />;
}

export function FramedScreen({ name }: { readonly name: ShowcaseScreenName }) {
  const { ref, near } = useNear();
  return near ? (
    <Suspense fallback={<ScreenPlaceholder />}>
      <HomeScreen name={name} />
    </Suspense>
  ) : (
    <div ref={ref}>
      <ScreenPlaceholder />
    </div>
  );
}
