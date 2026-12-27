import { expect, test } from "bun:test";
import vm from "node:vm";
import { FIRST_SCRIPT, inOrder } from "./prerender/scripts";

const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/** The first view the homepage's script picks before React runs. */
function firstView(origin: string) {
  const dataset: DOMStringMap = {};
  vm.runInNewContext(FIRST_SCRIPT, {
    document: { documentElement: { dataset, toggleAttribute() {} }, fonts: { load() {} } },
    localStorage: { getItem: () => null },
    location: { origin },
    navigator: { userAgent: CHROME },
  });
  return dataset.firstView;
}

test.each([
  ["https://myakiba.app", "Chrome"],
  ["https://www.myakiba.app", "Chrome"],
  ["https://myakiba.example.com", "other"],
  ["https://myakiba.app.example.com", "other"],
])("the homepage at %s first shows %s's install button", (origin, view) => {
  expect(firstView(origin)).toBe(view);
});

test("the homepage asks for its code in a browser with no PerformanceObserver", async () => {
  const asked: string[] = [];
  vm.runInNewContext(inOrder(["/hero.webp"], { dark: "", light: "" }, { dark: "", light: "" }), {
    document: {
      documentElement: { classList: { contains: () => false } },
      getElementById: (id: string) => ({ content: { id, children: [] } }),
      head: { append: (part: { id: string }) => asked.push(part.id) },
    },
    Image: class {
      onload = () => {};
      constructor() {
        queueMicrotask(() => this.onload());
      }
    },
    innerWidth: 1440,
    setTimeout() {},
    window: {},
  });
  await Bun.sleep(0);
  expect(asked).toEqual(["home-code", "home-extras"]);
});
