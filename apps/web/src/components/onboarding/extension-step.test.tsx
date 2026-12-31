import { afterEach, expect, jest, spyOn, test } from "bun:test";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  LISTING_URLS,
  SUPPORTED_BROWSERS,
  listIn,
  browseWith,
} from "../../../test/extension-browser";
import { elapse, runOnFakeTime } from "../../../test/fake-time";

runOnFakeTime();

const [CHROME] = SUPPORTED_BROWSERS;
browseWith(CHROME.userAgent);
listIn(CHROME.store);

const { currentExtension, loadExtension, mockEntryPoints, onboardingDialog, renderWithDialog } =
  await import("../../../test/extension-entry-points");
await mockEntryPoints();
const { ExtensionStep } = await import("./extension-step");

const ONBOARDING_KEY = "myakiba:onboarding-v2";
const EXTENSION_STEP_TITLE = "Install the myakiba extension.";

const renderOnboarding = () => renderWithDialog(onboardingDialog());

async function openExtensionStep(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Getting Started" }));
  await screen.findByRole("dialog", { name: "Welcome to myakiba." });
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByRole("dialog", { name: EXTENSION_STEP_TITLE });
}

function reloadWith(options: Parameters<typeof loadExtension>[0]) {
  cleanup();
  loadExtension(options);
  renderOnboarding();
}

afterEach(() => {
  localStorage.clear();
});

test("an installed extension reads as connected", async () => {
  loadExtension({ installed: true });
  render(<ExtensionStep />);

  expect(await screen.findByText("Extension connected")).toBeDefined();
  expect(screen.queryByRole("link")).toBeNull();
});

test("with no extension it links to the store listing", async () => {
  loadExtension({ installed: false });
  render(<ExtensionStep />);

  expect(screen.getByRole("status").textContent).toBe("Looking for the extension…");
  expect(await screen.findByText("Not installed")).toBeDefined();
  expect(
    screen
      .getByRole("link", { name: "Install from the Chrome Web Store (opens in a new tab)" })
      .getAttribute("href"),
  ).toBe(LISTING_URLS.chromeWebStore);
  expect(screen.getByRole("button", { name: "Reload page" })).toBeDefined();
});

test("an extension that is too old asks for an update", async () => {
  loadExtension({ protocols: { min: 0, max: 0 } });
  render(<ExtensionStep />);

  expect(await screen.findByText("Update needed")).toBeDefined();
  expect(screen.getByRole("link", { name: "How to update it (opens in a new tab)" })).toBeDefined();
  expect(screen.getByRole("button", { name: "Reload page" })).toBeDefined();
});

test("an update keeps reading as update needed until the page reloads", async () => {
  loadExtension({ protocols: { min: 0, max: 0 } });
  render(<ExtensionStep />);
  await screen.findByText("Update needed");

  currentExtension().setInstalled(false);
  cleanup();
  render(<ExtensionStep />);

  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Update needed"));
  await elapse(600);
  expect(screen.getByRole("status").textContent).toBe("Update needed");
});

test("a new install shows after the reload, and onboarding reopens at the extension step", async () => {
  const reload = spyOn(window.location, "reload").mockImplementation(() => {});
  loadExtension({ installed: false });
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  renderOnboarding();
  await openExtensionStep(user);
  expect(await screen.findByText("Not installed")).toBeDefined();

  await user.click(screen.getByRole("button", { name: "Reload page" }));
  expect(reload).toHaveBeenCalledTimes(1);
  reloadWith({ installed: true });

  await screen.findByRole("dialog", { name: EXTENSION_STEP_TITLE });
  expect(await screen.findByText("Extension connected")).toBeDefined();
  reload.mockRestore();
});

test("onboarding closed at the extension step stays closed after a reload", async () => {
  loadExtension({ installed: false });
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  renderOnboarding();
  await openExtensionStep(user);

  await user.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  reloadWith({ installed: false });

  await elapse(600);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("onboarding moved past the extension step does not reopen there after a reload", async () => {
  loadExtension({ installed: false });
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  renderOnboarding();
  await openExtensionStep(user);

  await user.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByRole("dialog", { name: "Pick your first items." });
  reloadWith({ installed: false });

  await elapse(600);
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("onboarding opened in a second tab leaves the first tab's extension step to reopen", async () => {
  loadExtension({ installed: false });
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  renderOnboarding();
  localStorage.setItem(ONBOARDING_KEY, JSON.stringify({ extensionStepOpen: true }));
  window.dispatchEvent(new StorageEvent("storage", { key: ONBOARDING_KEY }));

  await user.click(screen.getByRole("button", { name: "Getting Started" }));
  await screen.findByRole("dialog", { name: "Welcome to myakiba." });

  expect(localStorage.getItem(ONBOARDING_KEY)).toContain('"extensionStepOpen":true');
});
