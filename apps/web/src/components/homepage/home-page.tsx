import "@/components/demos/look.css";
// It registers a property, and the browser restyles a whole page that such a stylesheet joins later.
import "@/components/demos/command-menu/command-menu.css";
import { Analytics } from "@/components/homepage/analytics";
import { Closing } from "@/components/homepage/closing";
import { Collection } from "@/components/homepage/collection";
import { Expenses } from "@/components/homepage/expenses";
import FAQsSection from "@/components/homepage/faqs";
import { EnterPicker } from "@/components/homepage/enter-picker";
import { HomeFooter } from "@/components/homepage/footer";
import { HomeHeader } from "@/components/homepage/header";
import { Hero } from "@/components/homepage/hero";
import { HowItWorks } from "@/components/homepage/how-it-works";
import { useFillAhead } from "@/components/homepage/later";
import { More } from "@/components/homepage/more";
import { Orders } from "@/components/homepage/orders";
import { Releases } from "@/components/homepage/releases";
import { Turntable } from "@/components/homepage/showcase/turntable";
import "@/components/homepage/home.css";

export function HomePage() {
  useFillAhead();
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
      <EnterPicker />
    </div>
  );
}
