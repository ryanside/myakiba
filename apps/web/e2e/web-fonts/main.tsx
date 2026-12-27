import ReactDOM from "react-dom/client";
import { keepWordsWhole, wholeFont } from "@/lib/load-font";

const parameters = new URLSearchParams(location.search);
const styles = () => import("./styles");

wholeFont.addEventListener("change", () => {
  const text = document.querySelector<HTMLElement>("[data-testid=text]");
  if (text) text.dataset.measured = String(text.getBoundingClientRect().width);
});
// The homepage gets the stylesheet that declares the faces only later.
if (parameters.has("late")) document.addEventListener("click", styles);
else await styles();
keepWordsWhole();

const root = document.querySelector("#app");
if (!root) throw new Error("The page has no #app");
ReactDOM.createRoot(root).render(
  <span data-testid="text" className="text-5xl whitespace-nowrap">
    {parameters.get("text")}
  </span>,
);
