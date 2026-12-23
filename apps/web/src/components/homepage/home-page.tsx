import { useEffect } from "react";
import "@/components/demos/look.css";
// It registers a property, and the browser restyles a whole page that such a stylesheet joins later.
import "@/components/demos/command-menu/command-menu.css";
import { Analytics } from "@/components/homepage/analytics";
import { Closing } from "@/components/homepage/closing";
import { Collection } from "@/components/homepage/collection";
import { Expenses } from "@/components/homepage/expenses";
import FAQsSection from "@/components/homepage/faqs";
import { HomeFooter } from "@/components/homepage/footer";
import { HomeHeader } from "@/components/homepage/header";
import { Hero } from "@/components/homepage/hero";
import { HowItWorks } from "@/components/homepage/how-it-works";
import { useFillAhead } from "@/components/homepage/later";
import { More } from "@/components/homepage/more";
import { Orders } from "@/components/homepage/orders";
import { Releases } from "@/components/homepage/releases";
import { Turntable } from "@/components/homepage/showcase/turntable";
import { firstDrawn } from "@/components/homepage/showcase/use-stage";
import { appStyles } from "@/lib/app-styles";
import "@/components/homepage/home.css";

/** Where the shelf is not drawn, the rest of the app's styles wait this long. */
const SETTLE_MS = 6000;

/** The app's whole stylesheet and the full fonts come after the first screen, which has all it needs. */
function useAppStylesLast() {
  useEffect(() => {
    const timer = window.setTimeout(appStyles, SETTLE_MS);
    const afterShelf = async () => {
      await firstDrawn;
      await appStyles();
    };
    void afterShelf();
    return () => window.clearTimeout(timer);
  }, []);
}

export function HomePage() {
  useFillAhead();
  useAppStylesLast();
  return (
    <div className="home-page min-h-screen min-w-0 overflow-x-clip bg-background text-foreground">
      <HomeHeader />
      <main>
        <Hero />
        <div className="home-frame home-work">
          <div className="min-w-0">
            <HowItWorks />
            <Collection />
            <Orders />
            <Releases />
            <Expenses />
            <Analytics />
            <More />
            <FAQsSection />
          </div>
          <Turntable className="home-rail" />
        </div>
        <Closing />
      </main>
      <HomeFooter />
    </div>
  );
}
