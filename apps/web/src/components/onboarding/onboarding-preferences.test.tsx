import { afterEach, expect, mock, test } from "bun:test";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toast";
import { answerAuth, refuse, resetAuthAnswers, type } from "../../../test/better-auth";
import type { AuthRequest } from "../../../test/better-auth";
import { generateUsername } from "@myakiba/contracts/shared/generated-username";
import { elapse, runOnFakeTime } from "../../../test/fake-time";

runOnFakeTime();

let invalidations = 0;
const session = {
  user: { currency: "USD", dateFormat: "MM/DD/YYYY", username: generateUsername() },
};
const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  useNavigate: () => async () => {},
  useRouter: () => ({
    invalidate: async () => {
      invalidations += 1;
    },
  }),
  getRouteApi: () => ({ useRouteContext: () => ({ session }) }),
}));
const { OnboardingProvider, useOpenOnboarding } = await import("./onboarding-dialog");

function GettingStartedButton() {
  const openOnboarding = useOpenOnboarding();
  return (
    <button type="button" onClick={openOnboarding}>
      Getting Started
    </button>
  );
}

const USERNAME_CHECK_MS = 1000;
const PREFERENCES_STEP_TITLE = "Welcome to myakiba.";

afterEach(() => {
  localStorage.clear();
  resetAuthAnswers();
  invalidations = 0;
});

function serve(answer: (request: AuthRequest) => Response) {
  return answerAuth((request) =>
    request.path === "/is-username-available"
      ? Response.json({ available: true })
      : answer(request),
  );
}

async function openPreferencesStep() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Toaster>
        <OnboardingProvider>
          <GettingStartedButton />
        </OnboardingProvider>
      </Toaster>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Getting Started" }));
  await screen.findByRole("dialog", { name: PREFERENCES_STEP_TITLE });
}

async function savePreferences() {
  await openPreferencesStep();
  type("Username", "collector");
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
}

test("the date formats are a group named Date format", async () => {
  await openPreferencesStep();

  const formats = within(screen.getByRole("group", { name: "Date format" }));
  expect(formats.getByRole("button", { name: "MM/DD/YYYY" })).toBeTruthy();
});

test("saved onboarding preferences move on to the next step", async () => {
  const requests = serve(() => Response.json({ status: true }));

  await savePreferences();

  expect(
    await screen.findByRole("dialog", { name: "Install the myakiba extension." }),
  ).toBeTruthy();
  expect(invalidations).toBe(1);
  expect(requests.filter(({ path }) => path === "/update-user")).toEqual([
    {
      path: "/update-user",
      body: { username: "collector" },
    },
  ]);
});

test("refused onboarding preferences show the server's text and stay on the step", async () => {
  serve(() =>
    refuse(400, "Bad Request", { code: "USERNAME_IS_ALREADY_TAKEN", message: "Username taken" }),
  );

  await savePreferences();

  expect(await screen.findByText("Username taken")).toBeTruthy();
  expect(screen.getByRole("dialog", { name: PREFERENCES_STEP_TITLE })).toBeTruthy();
  expect(invalidations).toBe(0);
});

test("onboarding preferences refused without a message show the dialog's own text", async () => {
  serve(() => refuse(500, "Internal Server Error"));

  await savePreferences();

  expect(await screen.findByText("Couldn't save preferences.")).toBeTruthy();
});

test("a taken username says so during onboarding", async () => {
  answerAuth(() => Response.json({ available: false }));
  await openPreferencesStep();

  type("Username", "taken");
  await elapse(USERNAME_CHECK_MS);

  expect(await screen.findByText("Username is already taken")).toBeTruthy();
});

test("a username check the server refuses shows its text during onboarding", async () => {
  answerAuth(() => refuse(422, "Unprocessable Entity", { message: "Username is invalid" }));
  await openPreferencesStep();

  type("Username", "bad name");
  await elapse(USERNAME_CHECK_MS);

  expect(await screen.findByText("Username is invalid")).toBeTruthy();
});

test("a network failure saving onboarding preferences shows safe feedback and stays", async () => {
  serve(() => {
    throw new TypeError("Failed to fetch");
  });
  await savePreferences();
  expect(
    await screen.findByText("Couldn't connect. Check your connection and try again."),
  ).toBeTruthy();
  expect(screen.getByRole("dialog", { name: PREFERENCES_STEP_TITLE })).toBeTruthy();
  expect(invalidations).toBe(0);
});

test("a network failure checking an onboarding username shows safe feedback", async () => {
  answerAuth(() => {
    throw new TypeError("Failed to fetch");
  });
  await openPreferencesStep();
  type("Username", "collector");
  await elapse(USERNAME_CHECK_MS);
  expect(
    await screen.findByText("Couldn't connect. Check your connection and try again."),
  ).toBeTruthy();
});

test("a username check that fails during onboarding lets Continue save", async () => {
  const requests = answerAuth(({ path }) => {
    if (path === "/is-username-available") throw new TypeError("Failed to fetch");
    return Response.json({ status: true });
  });
  await openPreferencesStep();
  type("Username", "collector");
  await elapse(USERNAME_CHECK_MS);
  expect(
    await screen.findByText("Couldn't connect. Check your connection and try again."),
  ).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "Continue" }));

  await screen.findByRole("dialog", { name: "Install the myakiba extension." });
  expect(requests.filter(({ path }) => path === "/update-user")).toHaveLength(1);
});

test("a username over 30 characters is told the limit during onboarding", async () => {
  answerAuth(() => Response.json({ available: true }));
  await openPreferencesStep();
  type("Username", "a".repeat(31));
  fireEvent.blur(screen.getByLabelText("Username"));

  expect(await screen.findByText("Username must be at most 30 characters")).toBeTruthy();
});
