import { afterEach, expect, jest, mock, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/toast";
import { answerAuth, refuse, resetAuthAnswers, type } from "../../../test/better-auth";
import { PassingTurnstile } from "../../../test/turnstile";
import { runOnFakeTime } from "../../../test/fake-time";

runOnFakeTime();

await mock.module("@marsidev/react-turnstile", () => ({ Turnstile: PassingTurnstile }));
type Navigation = { readonly to: string; readonly search?: Record<string, string> };
const navigations: Navigation[] = [];
const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  Link: ({ children }: { readonly children: ReactNode }) => <a href="/">{children}</a>,
  useNavigate: () => async (navigation: Navigation) => {
    navigations.push(navigation);
  },
}));
const { Route: ForgotPassword } = await import("@/routes/(auth)/forgot-password");
const { Route: ResetPassword } = await import("@/routes/(auth)/reset-password");

afterEach(() => {
  resetAuthAnswers();
  navigations.length = 0;
});

function renderPage(page: typeof ForgotPassword | typeof ResetPassword) {
  const Page = page.options.component;
  if (!Page) throw new Error("The route has no component");
  render(
    <Toaster>
      <Page />
    </Toaster>,
  );
}

function requestReset() {
  window.location.href = "http://localhost:3001/forgot-password";
  renderPage(ForgotPassword);
  type("Email", "collector@example.com");
  fireEvent.click(screen.getByRole("button", { name: "Send Reset Link" }));
}

function resetPassword() {
  window.location.href = "http://localhost:3001/reset-password?token=reset-token";
  renderPage(ResetPassword);
  type("New Password", "correct horse");
  type("Confirm Password", "correct horse");
  fireEvent.click(screen.getByRole("button", { name: "Reset Password" }));
}

test("the reset link request's email field tells a password manager it holds an email", () => {
  renderPage(ForgotPassword);

  expect(screen.getByLabelText("Email").getAttribute("autocomplete")).toBe("email");
});

test("the reset password fields tell a password manager they hold a new password", () => {
  window.location.href = "http://localhost:3001/reset-password?token=reset-token";
  renderPage(ResetPassword);

  expect(screen.getByLabelText("New Password").getAttribute("autocomplete")).toBe("new-password");
  expect(screen.getByLabelText("Confirm Password").getAttribute("autocomplete")).toBe(
    "new-password",
  );
});

test("a reset link request says where the link went", async () => {
  answerAuth(() => Response.json({ status: true }));

  requestReset();

  expect(await screen.findByText("Check your email")).toBeTruthy();
  expect(screen.getByText("collector@example.com")).toBeTruthy();
});

test("a refused reset link request shows the server's text", async () => {
  answerAuth(() => refuse(429, "Too Many Requests", { message: "Too many requests" }));

  requestReset();

  expect(await screen.findByText("Too many requests")).toBeTruthy();
  expect(screen.queryByText("Check your email")).toBeNull();
});

test("a reset link request refused without a message shows the page's own text", async () => {
  answerAuth(() => refuse(500, "Internal Server Error"));

  requestReset();

  expect(await screen.findByText("Failed to send password reset email")).toBeTruthy();
});

test("a password reset goes to login", async () => {
  const requests = answerAuth(() => Response.json({ status: true }));

  resetPassword();

  expect(await screen.findByText("Password reset successfully")).toBeTruthy();
  expect(navigations).toEqual([{ to: "/login" }]);
  expect(requests).toEqual([
    { path: "/reset-password", body: { newPassword: "correct horse", token: "reset-token" } },
  ]);
});

function openReset() {
  window.location.href = "http://localhost:3001/reset-password?token=reset-token";
  renderPage(ResetPassword);
  return userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
}

test.each([
  ["Confirm Password", "12345678", "1234567", "8", "Passwords do not match"],
  ["New Password", "1234567", "12345678", "8", "Passwords do not match"],
  ["New Password", "12345", "12345678", "678", "Password must be at least 8 characters"],
])(
  "a reset %s corrected from %s and %s clears its error, and Enter submits",
  async (label, password, confirmation, correction, error) => {
    const requests = answerAuth(() => Response.json({ status: true }));
    const person = openReset();
    await person.type(screen.getByLabelText("New Password"), password);
    await person.type(screen.getByLabelText("Confirm Password"), confirmation);
    await person.tab();
    expect(screen.queryAllByText(error)).toHaveLength(1);

    await person.type(screen.getByLabelText(label), correction);
    expect(screen.queryAllByText(error)).toHaveLength(0);
    await person.keyboard("{Enter}");

    await waitFor(() =>
      expect(requests).toEqual([
        { path: "/reset-password", body: { newPassword: "12345678", token: "reset-token" } },
      ]),
    );
  },
);

test("no reset field shows an error while it is first typed", async () => {
  const person = openReset();

  await person.type(screen.getByLabelText("New Password"), "1234");
  expect(screen.queryAllByText(/must be|do not match/)).toHaveLength(0);
  await person.type(screen.getByLabelText("New Password"), "5678");
  await person.type(screen.getByLabelText("Confirm Password"), "1234");
  expect(screen.queryAllByText(/must be|do not match/)).toHaveLength(0);
});

test("a refused password reset shows the server's text and stays", async () => {
  answerAuth(() => refuse(400, "Bad Request", { code: "INVALID_TOKEN", message: "Invalid token" }));

  resetPassword();

  expect(await screen.findByText("Invalid token")).toBeTruthy();
  expect(navigations).toEqual([]);
});

test("a password reset refused without a message shows the page's own text", async () => {
  answerAuth(() => refuse(500, "Internal Server Error"));

  resetPassword();

  await waitFor(() => expect(screen.getByText("Failed to reset password")).toBeTruthy());
});

for (const [name, submit] of [
  ["reset link request", requestReset],
  ["password reset", resetPassword],
] as const) {
  test(`a network failure during ${name} shows safe feedback and stays`, async () => {
    answerAuth(() => {
      throw new TypeError("Failed to fetch");
    });
    submit();
    expect(
      await screen.findByText("Couldn't connect. Check your connection and try again."),
    ).toBeTruthy();
    expect(navigations).toEqual([]);
  });
}
