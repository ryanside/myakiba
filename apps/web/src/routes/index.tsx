import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/components/homepage/home-page";
import { pageTags, SITE } from "@/lib/page-tags";

export const Route = createFileRoute("/")({
  component: HomePage,
  head: () => {
    const { meta, links } = pageTags({
      path: "",
      title: "myakiba - Collection Manager for Japanese Collectables",
      description:
        "myakiba is a collection management tool for Japanese pop-culture goods. Track your collection, orders, analytics, and expenses with a modern interface.",
    });
    const languages = ["en", "x-default"].map((hrefLang) => ({
      rel: "alternate",
      hrefLang,
      href: SITE,
    }));
    return { meta, links: [...links, ...languages] };
  },
});
