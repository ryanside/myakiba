import { createFileRoute } from "@tanstack/react-router";
import { HomePage } from "@/components/homepage/home-page";

export const Route = createFileRoute("/")({
  component: HomePage,
});
