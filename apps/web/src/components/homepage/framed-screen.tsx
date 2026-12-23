import { useCallback, useMemo } from "react";
import { useLater } from "@/components/homepage/later";
import { prepareShowcaseScreens } from "@/components/showcase/prepare";
import type { ShowcaseScreenName } from "@/components/showcase/screens";
import { ShowcaseScreen } from "@/components/showcase/showcase-screen";
import { reportDefect } from "@/lib/as-panic";

export function FramedScreen({ name }: { readonly name: ShowcaseScreenName }) {
  const now = useMemo(() => new Date(), []);
  const prepare = useCallback(async () => {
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
