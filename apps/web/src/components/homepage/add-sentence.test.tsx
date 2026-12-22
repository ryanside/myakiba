import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  jest,
  mock,
  spyOn,
  test,
} from "bun:test";
import { act, cleanup, render } from "@testing-library/react";
import { AddSentence } from "./add-sentence";

let deviceReduces = false;
const matchMedia = window.matchMedia.bind(window);
spyOn(window, "matchMedia").mockImplementation((query) => {
  const mediaQuery = matchMedia(query);
  Object.defineProperty(mediaQuery, "matches", {
    get: () => deviceReduces && query.includes("prefers-reduced-motion"),
  });
  return mediaQuery;
});

const realIntersectionObserver = globalThis.IntersectionObserver;
let setOnScreen: (isIntersecting: boolean) => void = () => {};
class OnScreen extends realIntersectionObserver {
  readonly #onChange: IntersectionObserverCallback;
  constructor(onChange: IntersectionObserverCallback) {
    super(onChange);
    this.#onChange = onChange;
  }
  override observe(target: Element) {
    setOnScreen = (isIntersecting) => {
      this.#onChange([{ isIntersecting, target } as IntersectionObserverEntry], this);
    };
    setOnScreen(true);
  }
}

beforeEach(() => {
  deviceReduces = false;
  globalThis.IntersectionObserver = OnScreen;
  jest.useFakeTimers();
});
afterEach(() => {
  cleanup();
  jest.useRealTimers();
  globalThis.IntersectionObserver = realIntersectionObserver;
});
afterAll(() => {
  mock.restore();
});

function renderSentence() {
  const { container } = render(<AddSentence />);
  const count = (selector: string) => container.querySelectorAll(selector).length;
  const sentence = () => {
    const root = container.querySelector<HTMLElement>("[data-phase]");
    return {
      phase: root?.dataset.phase,
      label: container.querySelector("[data-label]")?.textContent,
      place: container.querySelector("[data-place]")?.textContent,
      pictures: {
        waiting: count("[data-waiting] img"),
        flying: count("[data-flyer] img"),
        added: count("[data-added] img"),
      },
    };
  };
  const wait = (ms: number) => {
    act(() => {
      jest.advanceTimersByTime(ms);
    });
  };
  return { sentence, wait };
}

const figures = { label: "3 figures", place: "one order" };
const artbook = { label: "an artbook", place: "your collection" };

describe("AddSentence", () => {
  test("keeps every picture in one place as a pick waits, flies and is added", () => {
    const { sentence, wait } = renderSentence();
    const waiting = {
      ...figures,
      phase: "waiting",
      pictures: { waiting: 3, flying: 0, added: 0 },
    };
    expect(sentence()).toEqual(waiting);
    wait(1499);
    expect(sentence()).toEqual(waiting);

    wait(1);
    expect(sentence()).toEqual({
      ...figures,
      phase: "flying",
      pictures: { waiting: 0, flying: 3, added: 0 },
    });

    wait(760);
    expect(sentence()).toEqual({
      ...figures,
      phase: "added",
      pictures: { waiting: 0, flying: 0, added: 3 },
    });

    wait(2600);
    expect(sentence()).toEqual({
      ...artbook,
      phase: "waiting",
      pictures: { waiting: 1, flying: 0, added: 0 },
    });
  });

  test("lands a flight that scrolls away, then waits to be seen again", () => {
    const { sentence, wait } = renderSentence();
    wait(1500);
    expect(sentence().phase).toBe("flying");

    act(() => setOnScreen(false));
    wait(760);
    expect(sentence()).toMatchObject({ ...figures, phase: "added" });
    wait(5000);
    expect(sentence().phase).toBe("added");

    act(() => setOnScreen(true));
    wait(2600);
    expect(sentence()).toMatchObject({ ...artbook, phase: "waiting" });
  });

  test("holds one finished still when motion is reduced", () => {
    deviceReduces = true;
    const { sentence, wait } = renderSentence();
    wait(20_000);
    expect(sentence()).toEqual({
      ...figures,
      phase: "added",
      pictures: { waiting: 0, flying: 0, added: 3 },
    });
  });
});
