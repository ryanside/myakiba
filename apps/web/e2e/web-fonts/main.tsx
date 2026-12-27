import "../../src/fonts/fonts.css";
import "./web-fonts.css";
import ReactDOM from "react-dom/client";
import { keepWordsWhole } from "@/lib/load-font";

keepWordsWhole();

const root = document.querySelector("#app");
if (!root) throw new Error("The page has no #app");
ReactDOM.createRoot(root).render(
  <span data-testid="text" className="text-5xl whitespace-nowrap">
    {new URLSearchParams(location.search).get("text")}
  </span>,
);
