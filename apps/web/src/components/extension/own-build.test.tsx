import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import path from "node:path";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SAFARI, SUPPORTED_BROWSERS, browseWith, listIn } from "../../../test/extension-browser";
import { stopFakeTime } from "../../../test/fake-time";

const {
  click,
  loadExtension,
  mockEntryPoints,
  onboardingDialog,
  openAddStep,
  openOnboardingStep,
  renderWithDialog,
  resetEntryPoints,
} = await import("../../../test/extension-entry-points");
await mockEntryPoints();
const { ItemRefreshButton } = await import("@/components/item/item-refresh-button");
const { EmptyState } = await import("@/components/add/empty-state");
const { default: FAQsSection } = await import("@/components/homepage/faqs");
const { HowItWorks } = await import("@/components/homepage/how-it-works");
const { InstallAction } = await import("@/components/homepage/kit");

// How it works plays a demo that waits on the page's fonts, which happy-dom does not have.
Object.defineProperty(document, "fonts", {
  configurable: true,
  value: { status: "loaded", ready: Promise.resolve() },
});

const GUIDE =
  "https://github.com/ryanside/myakiba/blob/main/SETUP.md#run-the-extension-against-a-local-instance";
const [CHROME] = SUPPORTED_BROWSERS;
type User = ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  jest.useFakeTimers();
  window.happyDOM.setURL("https://myakiba.example.com/");
  listIn("chromeWebStore", "firefoxAddons");
  loadExtension({ installed: false });
});
afterEach(() => {
  resetEntryPoints();
  stopFakeTime();
});

const openQuestion = (question: string) => async (user: User) => {
  render(<FAQsSection />);
  await click(question)(user);
};

const SURFACES: readonly (readonly [string, (user: User) => void | Promise<void>])[] = [
  [
    "the empty Add page",
    () => {
      render(<EmptyState />);
    },
  ],
  [
    "an Item Refresh",
    async (user) => {
      renderWithDialog(<ItemRefreshButton isPending={false} onRequest={() => {}} />);
      await click("Refresh item details")(user);
    },
  ],
  [
    "onboarding's extension step",
    async (user) => {
      renderWithDialog(onboardingDialog());
      await openOnboardingStep(user, 1);
    },
  ],
  [
    "onboarding's add step",
    async (user) => {
      renderWithDialog(onboardingDialog());
      await openAddStep(user);
    },
  ],
  [
    "How it works",
    () => {
      render(<HowItWorks />);
    },
  ],
  ["the install answer", openQuestion("How do I install the myakiba browser extension?")],
];

test.each(
  SUPPORTED_BROWSERS.flatMap((browser) =>
    SURFACES.map(([surface, open]) => [surface, browser.name, browser.userAgent, open] as const),
  ),
)(
  "on a self-hosted site %s in %s says the site needs its own build and links to the guide",
  async (_surface, _browser, userAgent, open) => {
    browseWith(userAgent);

    await open(userEvent.setup({ advanceTimers: jest.advanceTimersByTime }));

    expect(await screen.findByText(/works only on myakiba\.app/u)).toBeDefined();
    expect(document.body.textContent).toMatch(/its own build|built for this site/u);
    expect(document.querySelector(`a[href="${GUIDE}"]`)).not.toBeNull();
    expect(document.querySelector('a[href*="chromewebstore"], a[href*="mozilla"]')).toBeNull();
  },
);

test("on a self-hosted site the homepage's install button goes to How it works", () => {
  browseWith(CHROME.userAgent);
  render(<InstallAction />);
  expect(screen.getByRole("button").textContent).toBe("How it works");
  expect(screen.getByRole("button").getAttribute("href")).toBe("#how-it-works");
});

test("on a self-hosted site the update answer says to build the extension again", async () => {
  await openQuestion("How do I update the myakiba browser extension?")(
    userEvent.setup({ advanceTimers: jest.advanceTimersByTime }),
  );
  expect(await screen.findByText(/Build it again/u)).toBeDefined();
  expect(document.querySelector(`a[href="${GUIDE}"]`)).not.toBeNull();
});

test("a browser no build runs in is told so on a self-hosted site too", async () => {
  browseWith(SAFARI);
  render(<EmptyState />);
  expect(await screen.findByText(/which runs on a computer in Chrome/u)).toBeDefined();
});

test("the guide's link names a section of SETUP.md", async () => {
  const setup = await Bun.file(path.join(import.meta.dir, "../../../../../SETUP.md")).text();
  const anchors = [...setup.matchAll(/^## (.+)$/gmu)].map(([, title = ""]) =>
    title.toLowerCase().replaceAll(" ", "-"),
  );
  expect(anchors).toContain(new URL(GUIDE).hash.slice(1));
});

test.each(["https://myakiba.app/", "https://www.myakiba.app/"])(
  "%s offers the store",
  (address) => {
    window.happyDOM.setURL(address);
    browseWith(CHROME.userAgent);
    render(<EmptyState />);
    expect(document.querySelector(`a[href="${GUIDE}"]`)).toBeNull();
    expect(screen.queryByText(/works only on myakiba\.app/u)).toBeNull();
  },
);
