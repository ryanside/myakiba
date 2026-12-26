import { afterEach, beforeEach, describe, expect, jest, setDefaultTimeout, test } from "bun:test";
import { configure, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  LISTING_URLS,
  SAFARI,
  SUPPORTED_BROWSERS,
  listIn,
  browseWith,
} from "../../../test/extension-browser";
import { elapse, stopFakeTime } from "../../../test/fake-time";
import type { SupportedBrowser } from "../../../test/extension-browser";

configure({ asyncUtilTimeout: 3000 });
setDefaultTimeout(30_000);

const {
  ADD_STEP_TITLE,
  loadExtension,
  onboardingDialog,
  openOnboardingStep,
  mockEntryPoints,
  openAddStep,
  renderWithDialog,
  resetEntryPoints,
} = await import("../../../test/extension-entry-points");
await mockEntryPoints();
const { default: FAQsSection } = await import("@/components/homepage/faqs");
const { HowItWorks } = await import("@/components/homepage/how-it-works");

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  resetEntryPoints();
  stopFakeTime();
});

const FAQ_UNDER_REVIEW = "The myakiba browser extension is under review";
const PICK_UNSUPPORTED = "Picking items needs the myakiba extension";
const inReviewAt = (storeName: string) => `The myakiba extension is in review at ${storeName}`;
const EXTENSION_STEP_TITLE = "Install the myakiba extension.";

function expectPickReviewNotice(text: string | null | undefined, storeName: string) {
  expect(text).toContain(inReviewAt(storeName));
  expect(text).toContain("Picking items works once it's approved.");
  expect(text).not.toMatch(/import|discord|sideload|unpacked/iu);
}

const installLink = (browser: SupportedBrowser) =>
  screen.queryByRole("link", { name: `Install from ${browser.storeName} (opens in a new tab)` });

const SURFACES = [
  {
    name: "onboarding's extension step",
    open: async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      renderWithDialog(onboardingDialog());
      await openOnboardingStep(user, 1);
      return screen.findByRole("dialog", { name: EXTENSION_STEP_TITLE });
    },
  },
  {
    name: "onboarding's add step",
    open: async () => {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      renderWithDialog(onboardingDialog());
      await openAddStep(user);
      return screen.getByRole("dialog", { name: ADD_STEP_TITLE });
    },
  },
] as const;

describe.each(SURFACES.map((surface) => [surface.name, surface] as const))(
  "%s",
  (_name, surface) => {
    describe.each(SUPPORTED_BROWSERS.map((browser) => [browser.name, browser] as const))(
      "in %s",
      (_browser, browser) => {
        test("links to this browser's store listing while the extension is missing", async () => {
          browseWith(browser.userAgent);
          listIn(browser.store);
          loadExtension({ installed: false });

          await surface.open();

          await waitFor(() =>
            expect(installLink(browser)?.getAttribute("href")).toBe(LISTING_URLS[browser.store]),
          );
          expect(screen.queryByText(/in review/u)).toBeNull();
        });

        test("shows the review notice while the extension is missing and this store has no listing", async () => {
          browseWith(browser.userAgent);
          listIn();
          loadExtension({ installed: false });

          const container = await surface.open();

          await screen.findByText(inReviewAt(browser.storeName));
          expectPickReviewNotice(container.textContent, browser.storeName);
          expect(installLink(browser)).toBeNull();
        });

        test("names the browser whose store lists the extension while this store reviews it", async () => {
          const other = SUPPORTED_BROWSERS.find(({ store }) => store !== browser.store);
          if (other === undefined) throw new Error("two supported browsers");
          browseWith(browser.userAgent);
          listIn(other.store);
          loadExtension({ installed: false });

          const container = await surface.open();

          await screen.findByText(inReviewAt(browser.storeName));
          expect(container.textContent).toContain(`Pick items in ${other.browsers} until then.`);
          expect(
            screen
              .getByRole("link", { name: `View on ${other.storeName} (opens in a new tab)` })
              .getAttribute("href"),
          ).toBe(LISTING_URLS[other.store]);
          expect(installLink(browser)).toBeNull();
        });

        test("shows no notice once the extension is installed, even with no listing", async () => {
          browseWith(browser.userAgent);
          listIn();
          loadExtension({ installed: true });

          await surface.open();
          await elapse(100);

          expect(screen.queryByText(/in review/u)).toBeNull();
          expect(installLink(browser)).toBeNull();
        });
      },
    );

    test("says the extension needs desktop Chrome or Firefox in another browser", async () => {
      browseWith(SAFARI);
      listIn("chromeWebStore", "firefoxAddons");
      loadExtension({ installed: false });

      await surface.open();

      expect(await screen.findByText(PICK_UNSUPPORTED)).toBeDefined();
      expect(screen.queryByRole("link", { name: /^Install from/u })).toBeNull();
    });
  },
);

test("onboarding's extension step reads as connected once the extension is installed", async () => {
  browseWith(SUPPORTED_BROWSERS[0].userAgent);
  listIn();
  loadExtension({ installed: true });

  await SURFACES[0].open();

  expect(await screen.findByText("Extension connected")).toBeDefined();
});

async function faqAnswer() {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  render(<FAQsSection />);
  await user.click(
    screen.getByRole("button", { name: "How do I install the myakiba browser extension?" }),
  );
  const answer = await screen.findByText(/install it|under review/u);
  return answer;
}

test("the FAQ says the extension is under review while no store lists it", async () => {
  listIn();

  const answer = await faqAnswer();

  expect(answer.textContent).toBe(
    `${FAQ_UNDER_REVIEW}. It will be in the Chrome Web Store and Firefox Add-ons soon.`,
  );
  expect(screen.queryByRole("link", { name: /Chrome Web Store|Firefox Add-ons/u })).toBeNull();
});

test("the FAQ links each listed store and says which are still reviewing", async () => {
  listIn("chromeWebStore");

  const answer = await faqAnswer();

  expect(screen.getByRole("link", { name: "the Chrome Web Store" }).getAttribute("href")).toBe(
    LISTING_URLS.chromeWebStore,
  );
  expect(answer.textContent).toContain("for Chrome, Edge and other Chromium browsers.");
  expect(answer.textContent).toContain("It is still under review at Firefox Add-ons.");
});

test("the FAQ links both stores once both list the extension", async () => {
  listIn("chromeWebStore", "firefoxAddons");

  const answer = await faqAnswer();

  expect(screen.getByRole("link", { name: "the Chrome Web Store" }).getAttribute("href")).toBe(
    LISTING_URLS.chromeWebStore,
  );
  expect(screen.getByRole("link", { name: "Firefox Add-ons" }).getAttribute("href")).toBe(
    LISTING_URLS.firefoxAddons,
  );
  expect(answer.textContent).toBe(
    "On a computer, install it from the Chrome Web Store for Chrome, Edge and other Chromium browsers, or from Firefox Add-ons.",
  );
});

// How it works plays a demo that waits on the page's fonts, which happy-dom does not have.
Object.defineProperty(document, "fonts", {
  configurable: true,
  value: { status: "loaded", ready: Promise.resolve() },
});

function installStep() {
  render(<HowItWorks />);
  const lead = screen.getByText("Install the myakiba extension", { exact: false });
  return lead.closest("li");
}

const INSTALL_LINK = { name: "Install the myakiba extension (opens in a new tab)" } as const;

test("How it works says the extension waits on store review while no store lists it", () => {
  listIn();
  browseWith(SUPPORTED_BROWSERS[0].userAgent);

  const step = installStep();

  expect(step?.textContent).toContain(
    "in Chrome or Firefox on a computer, once it passes store review.",
  );
  expect(screen.queryByRole("link", INSTALL_LINK)).toBeNull();
});

test("How it works names the browsers a store lists and links a visitor to their listing", () => {
  listIn("chromeWebStore");
  browseWith(SUPPORTED_BROWSERS[0].userAgent);

  const step = installStep();

  expect(step?.textContent).toContain("in Chrome on a computer. Firefox is in review.");
  expect(screen.getByRole("link", INSTALL_LINK).getAttribute("href")).toBe(
    LISTING_URLS.chromeWebStore,
  );
});

test("How it works links no listing for a visitor whose store still reviews the extension", () => {
  listIn("chromeWebStore");
  browseWith(SUPPORTED_BROWSERS[1].userAgent);

  installStep();

  expect(screen.queryByRole("link", INSTALL_LINK)).toBeNull();
});

test("How it works names both browsers once both stores list the extension", () => {
  listIn("chromeWebStore", "firefoxAddons");
  browseWith(SUPPORTED_BROWSERS[1].userAgent);

  const step = installStep();

  expect(step?.textContent).toContain("in Chrome or Firefox on a computer.");
  expect(step?.textContent).not.toContain("review");
  expect(screen.getByRole("link", INSTALL_LINK).getAttribute("href")).toBe(
    LISTING_URLS.firefoxAddons,
  );
});

test("the update link opens an FAQ answer that says how to update, even while every store reviews", async () => {
  listIn();
  const { UPDATE_LINK } = await import("@/components/extension/extension-notice");
  window.location.hash = new URL(UPDATE_LINK.href, "https://myakiba.test").hash;

  render(<FAQsSection />);

  const answer = await screen.findByText(/updates the extension/u);
  expect(answer.textContent).toContain("Check for Updates");
  expect(answer.textContent).toContain("reload myakiba");
  expect(answer.textContent).not.toContain("in review");
  window.location.hash = "";
});

test("the update answer tells Chrome users how to update now without removing the extension", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  render(<FAQsSection />);
  await user.click(
    screen.getByRole("button", { name: "How do I update the myakiba browser extension?" }),
  );

  const answer = await screen.findByText(/updates the extension/u);
  expect(answer.textContent).toContain(
    "In Chrome, open chrome://extensions, turn on Developer mode and click Update.",
  );
  expect(answer.textContent).not.toContain("remove the extension");
});
