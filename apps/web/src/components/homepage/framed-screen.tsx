import { useCallback, useMemo } from "react";
import { useLater } from "@/components/homepage/later";
import type { ShowcaseScreenName } from "@/components/showcase/screens";
import { reportDefect } from "@/lib/as-panic";

export function FramedScreen({ name }: { readonly name: ShowcaseScreenName }) {
  const now = useMemo(() => new Date(), []);
  // Every screen's code comes with these, so they wait until the page comes near one.
  const prepare = useCallback(async () => {
    const [{ prepareShowcaseScreens }, { ShowcaseScreen }] = await Promise.all([
      import("@/components/showcase/prepare"),
      import("@/components/showcase/showcase-screen"),
    ]);
    try {
      await prepareShowcaseScreens([name]);
    } catch (error) {
      reportDefect(error);
    }
    return ShowcaseScreen;
  }, [name]);
  const { placeRef, content: Screen } = useLater(prepare, false);
  return Screen ? (
    <Screen name={name} now={now} className="w-full animate-data-in" />
  ) : (
    <div ref={placeRef}>
      <div className="aspect-[1440/900] w-full bg-background" />
    </div>
  );
}
