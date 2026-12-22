import { createFileRoute } from "@tanstack/react-router";
import "@/components/demos/look.css";
import { BackdropSwitcher } from "@/components/homepage/backdrop/backdrop";
import { Closing } from "@/components/homepage/closing";
import { Collection } from "@/components/homepage/collection";
import FAQsSection from "@/components/homepage/faqs";
import { HomeFooter } from "@/components/homepage/footer";
import { HomeHeader } from "@/components/homepage/header";
import { Hero } from "@/components/homepage/hero";
import { HowItWorks } from "@/components/homepage/how-it-works";
import { More } from "@/components/homepage/more";
import { Orders } from "@/components/homepage/orders";
import { Releases } from "@/components/homepage/releases";
import { Analytics, Expenses } from "@/components/homepage/spending";
import "@/components/homepage/home.css";

export const Route = createFileRoute("/")({
  component: HomeComponent,
});

function HomeComponent() {
  return (
    <div className="home-page min-h-screen min-w-0 overflow-x-clip bg-background text-foreground">
      <HomeHeader />
      <main>
        <Hero />
        <HowItWorks />
        <Collection />
        <Orders />
        <Releases />
        <Expenses />
        <Analytics />
        <More />
        <FAQsSection />
        <Closing />
      </main>
      <HomeFooter />
      <BackdropSwitcher />
    </div>
  );
}
