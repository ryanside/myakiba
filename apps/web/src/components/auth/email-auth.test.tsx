import { afterEach, expect, jest, mock, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { Toaster } from "@/components/ui/toast";
import { answerAuth, refuse, resetAuthAnswers, type } from "../../../test/better-auth";
import type { AuthRequest } from "../../../test/better-auth";
import { elapse, stopFakeTime } from "../../../test/fake-time";
import { PassingTurnstile } from "../../../test/turnstile";

await mock.module("@marsidev/react-turnstile", () => ({ Turnstile: PassingTurnstile }));
type Navigation = { readonly to: string; readonly search?: Record<string, string> };
const navigations: Navigation[] = [];
const realRouter = await import("@tanstack/react-router");
await mock.module("@tanstack/react-router", () => ({
  ...realRouter,
  Link: (props: Pick<ComponentProps<"a">, "children" | "aria-label">) => (
    <a href="/" aria-label={props["aria-label"]}>
      {props.children}
    </a>
  ),
  useNavigate: () => async (navigation: Navigation) => {
    navigations.push(navigation);
  },
}));
const { AuthHeading } = await import("./auth-heading");
const { default: SignInForm } = await import("./sign-in-form");
const { default: SignUpForm } = await import("./sign-up-form");

window.location.href = "http://localhost:3001/login";

const USERNAME_CHECK_MS = 1000;

afterEach(stopFakeTime);
afterEach(() => {
  resetAuthAnswers();
  navigations.length = 0;
});

const user = {
  id: "user-1",
  name: "collector",
  username: "collector",
  email: "collector@example.com",
  emailVerified: true,
  image: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function serve(answer: (request: AuthRequest) => Response | Promise<Response>) {
  return answerAuth((request) =>
    request.path === "/get-session" ? Response.json(null) : answer(request),
  );
}

function signIn(password = "correct horse") {
  render(
    <Toaster>
      <SignInForm redirectTo="/dashboard" />
    </Toaster>,
  );
  type("Email", "collector@example.com");
  type("Password", password);
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

function signUp(password = "correct horse") {
  render(
    <Toaster>
      <SignUpForm />
    </Toaster>,
  );
  type("Username", "collector");
  type("Email", "collector@example.com");
  type("Password", password);
  fireEvent.click(screen.getByRole("button", { name: "Register" }));
}

function sentPasswords(requests: readonly AuthRequest[], path: string) {
  return requests
    .filter((request) => request.path === path)
    .map(({ body }) => (body as { readonly password?: string }).password);
}

test("a sign-in with an unverified email asks to verify it instead of the server's text", async () => {
  serve(() =>
    refuse(403, "Forbidden", { code: "EMAIL_NOT_VERIFIED", message: "Email not verified" }),
  );

  signIn();

  expect(await screen.findByText("Verify your email to sign in")).toBeTruthy();
  expect(screen.getByText("Check your inbox for a verification email.")).toBeTruthy();
  expect(screen.queryByText("Email not verified")).toBeNull();
});

test.each([
  ["a refused captcha", "VERIFICATION_FAILED", "Captcha verification failed"],
  ["a ban", "BANNED_USER", "You have been banned from this application."],
])("a sign-in refused for %s says so, not to verify the email", async (_case, code, message) => {
  serve(() => refuse(403, "Forbidden", { code, message }));

  signIn();

  expect(await screen.findByText(message)).toBeTruthy();
  expect(screen.queryByText(/verify your email/u)).toBeNull();
});

test("a sign-in sends a short password to the server and shows its answer", async () => {
  const requests = serve(() =>
    refuse(401, "Unauthorized", {
      code: "INVALID_EMAIL_OR_PASSWORD",
      message: "Invalid email or password",
    }),
  );

  signIn("hunt2");

  await waitFor(() => expect(sentPasswords(requests, "/sign-in/email")).toEqual(["hunt2"]));
  expect(await screen.findByText("Invalid email or password")).toBeTruthy();
});

test("the sign-in fields tell a password manager what they hold", () => {
  render(<SignInForm redirectTo="/dashboard" />);

  const email = screen.getByLabelText("Email");
  const password = screen.getByLabelText("Password");
  expect([email.getAttribute("name"), email.getAttribute("type")]).toEqual(["email", "email"]);
  expect(email.getAttribute("autocomplete")).toBe("email");
  expect([password.getAttribute("name"), password.getAttribute("type")]).toEqual([
    "password",
    "password",
  ]);
  expect(password.getAttribute("autocomplete")).toBe("current-password");
});

test("only sign-in offers Forgot password?", () => {
  render(<SignInForm redirectTo="/dashboard" />);
  expect(screen.queryByText("Forgot password?") !== null).toBe(true);
  cleanup();

  render(<SignUpForm />);
  expect(screen.queryByText("Forgot password?") === null).toBe(true);
});

test("a sign-in refused without a message shows the status text", async () => {
  serve(() => refuse(429, "Too Many Requests"));

  signIn();

  expect(await screen.findByText("Too Many Requests")).toBeTruthy();
  expect(screen.getByText("Couldn't sign in")).toBeTruthy();
});

test.each([
  ["Sign in", "Couldn't sign in"],
  ["Continue with Google", "Couldn't sign in with Google"],
])(
  "a sign-in by %s refused without a message or a status text says it failed",
  async (button, text) => {
    serve(() => new Response("<h1>Blocked</h1>", { status: 403 }));
    render(
      <Toaster>
        <SignInForm redirectTo="/dashboard" />
      </Toaster>,
    );
    type("Email", "collector@example.com");
    type("Password", "correct horse");

    fireEvent.click(screen.getByRole("button", { name: button }));

    expect(await screen.findByText(text)).toBeTruthy();
  },
);

test.each([
  ["Register", "Couldn't create your account"],
  ["Continue with Google", "Couldn't sign up with Google"],
])(
  "a sign-up by %s refused without a message or a status text says it failed",
  async (button, text) => {
    serve(({ path }) =>
      path === "/is-username-available"
        ? Response.json({ available: true })
        : new Response("<h1>Blocked</h1>", { status: 403 }),
    );
    await fillSignUp({});

    fireEvent.click(screen.getByRole("button", { name: button }));

    expect(await screen.findByText(text)).toBeTruthy();
  },
);

test("a sign-up asks to verify the email", async () => {
  const requests = serve(() => Response.json({ token: null, user }));

  signUp();

  await waitFor(() =>
    expect(navigations).toEqual([
      {
        to: "/login",
        search: { view: "verify-email", email: "collector@example.com", redirect: "/dashboard" },
      },
    ]),
  );
  expect(requests.map(({ path }) => path)).toContain("/sign-up/email");
});

test("a refused sign-up shows the server's text", async () => {
  serve(({ path }) =>
    path === "/sign-up/email"
      ? refuse(422, "Unprocessable Entity", {
          code: "USER_ALREADY_EXISTS",
          message: "User already exists. Use another email.",
        })
      : Response.json({ available: true }),
  );

  signUp();

  expect(await screen.findByText("User already exists. Use another email.")).toBeTruthy();
  expect(navigations).toEqual([]);
});

test("a sign-up refused without a message shows the status text", async () => {
  serve(({ path }) =>
    path === "/sign-up/email"
      ? refuse(500, "Internal Server Error")
      : Response.json({ available: true }),
  );

  signUp();

  expect(await screen.findByText("Internal Server Error")).toBeTruthy();
});

test("a sign-up refuses a password under 8 characters before asking the server", async () => {
  const requests = serve(() => Response.json({ available: true }));

  signUp("hunt2");

  expect(await screen.findByText("Password must be at least 8 characters")).toBeTruthy();
  expect(sentPasswords(requests, "/sign-up/email")).toEqual([]);
});

test("the sign-up fields tell a password manager what they hold", () => {
  render(<SignUpForm />);

  expect(screen.getByLabelText("Username").getAttribute("autocomplete")).toBe("username");
  expect(screen.getByLabelText("Email").getAttribute("autocomplete")).toBe("email");
  expect(screen.getByLabelText("Password").getAttribute("autocomplete")).toBe("new-password");
});

test("a taken username says so while signing up", async () => {
  serve(() => Response.json({ available: false }));
  jest.useFakeTimers();
  render(<SignUpForm />);

  type("Username", "taken");
  await elapse(USERNAME_CHECK_MS);

  expect(await screen.findByText("Username is already taken")).toBeTruthy();
});

test.each([
  ["with its reason", { message: "Username is invalid" }],
  ["without a reason", undefined],
])("a username the check refuses %s says so and Register sends nothing", async (_, reason) => {
  const requests = serve(() => refuse(422, "Unprocessable Entity", reason));
  jest.useFakeTimers();
  const person = await fillSignUp({ Username: "bad name" });
  await elapse(USERNAME_CHECK_MS);
  expect(await screen.findByText("Username is invalid")).toBeTruthy();

  await person.click(screen.getByRole("button", { name: "Register" }));
  await elapse(USERNAME_CHECK_MS);

  expect(sentPasswords(requests, "/sign-up/email")).toEqual([]);
});

const loseConnection = (): never => {
  throw new TypeError("Failed to fetch");
};

test.each([
  [
    "loses the connection",
    "Couldn't connect. Check your connection and try again.",
    loseConnection,
  ],
  [
    "is refused without a reason",
    "Couldn't check that username",
    () => refuse(500, "Internal Server Error"),
  ],
])("a username check that %s says so and lets Register go through", async (_case, text, answer) => {
  const requests = serve(({ path }) =>
    path === "/is-username-available" ? answer() : Response.json({ token: null }),
  );
  jest.useFakeTimers();
  const person = await fillSignUp({});
  await elapse(USERNAME_CHECK_MS);
  expect(await screen.findByText(text)).toBeTruthy();

  await person.click(screen.getByRole("button", { name: "Register" }));

  await waitFor(() => expect(sentPasswords(requests, "/sign-up/email")).toEqual(["12345678"]));
});

test("an older username check that answers late leaves the newer one's notice", async () => {
  const older = Promise.withResolvers<Response>();
  const requests = serve(({ body }) =>
    Bun.deepEquals(body, { username: "older" }) ? older.promise : loseConnection(),
  );
  jest.useFakeTimers();
  render(<SignUpForm />);
  type("Username", "older");
  await elapse(USERNAME_CHECK_MS);
  expect(requests).toHaveLength(1);
  type("Username", "newer");
  await elapse(USERNAME_CHECK_MS);
  const notice = "Couldn't connect. Check your connection and try again.";
  expect(await screen.findByText(notice)).toBeTruthy();

  older.resolve(Response.json({ available: true }));
  await elapse(USERNAME_CHECK_MS);

  expect(screen.queryAllByText(notice)).toHaveLength(1);
});

async function fillSignUp(values: { readonly [label: string]: string }) {
  render(
    <Toaster>
      <SignUpForm />
    </Toaster>,
  );
  const person = userEvent.setup(
    jest.isFakeTimers() ? { advanceTimers: jest.advanceTimersByTime } : {},
  );
  const filled = { Username: "collector", Email: "c@example.com", Password: "12345678", ...values };
  for (const [label, value] of Object.entries(filled)) {
    await person.type(screen.getByLabelText(label), value);
  }
  return person;
}

test.each([
  ["Username", "a".repeat(31), "Username must be at most 30 characters", "{Backspace}"],
  ["Email", "bad", "Invalid email address", "@example.com"],
  ["Password", "12345", "Password must be at least 8 characters", "678"],
])(
  "a sign-up %s corrected after leaving the field clears its error, and Enter submits",
  async (label, wrong, error, correction) => {
    const requests = serve(() => Response.json({ available: true }));
    const person = await fillSignUp({ [label]: wrong });
    await person.tab();
    expect(screen.queryAllByText(error)).toHaveLength(1);

    await person.type(screen.getByLabelText(label), correction);
    expect(screen.queryAllByText(error)).toHaveLength(0);
    await person.keyboard("{Enter}");

    await waitFor(() => expect(sentPasswords(requests, "/sign-up/email")).toEqual(["12345678"]));
  },
);

test("a password refused on Enter keeps its error until it is long enough", async () => {
  const requests = serve(() => Response.json({ available: true }));
  const person = await fillSignUp({ Password: "12345" });
  await person.keyboard("{Enter}");
  expect(await screen.findByText("Password must be at least 8 characters")).toBeTruthy();

  await person.keyboard("67");
  expect(screen.queryAllByText("Password must be at least 8 characters")).toHaveLength(1);
  await person.keyboard("8");
  expect(screen.queryAllByText("Password must be at least 8 characters")).toHaveLength(0);
  await person.keyboard("{Enter}");

  await waitFor(() => expect(sentPasswords(requests, "/sign-up/email")).toEqual(["12345678"]));
});

test("Enter right after correcting a taken username checks the new one and signs up", async () => {
  const requests = serve(({ path, body }) =>
    Response.json({
      available: path !== "/is-username-available" || !Bun.deepEquals(body, { username: "taken" }),
    }),
  );
  jest.useFakeTimers();
  const person = await fillSignUp({ Username: "taken" });
  await elapse(USERNAME_CHECK_MS);
  expect(await screen.findByText("Username is already taken")).toBeTruthy();

  await person.type(screen.getByLabelText("Username"), "-not{Enter}");

  await waitFor(() => expect(sentPasswords(requests, "/sign-up/email")).toEqual(["12345678"]));
  expect(
    requests.filter(({ path }) => path === "/is-username-available").map(({ body }) => body),
  ).toEqual([{ username: "taken" }, { username: "taken-not" }]);
});

test.each([
  ["Username", "ta", "Username must be at least 3 characters"],
  ["Password", "123", "Password must be at least 8 characters"],
])(
  "a sign-up %s made invalid while submit waits for the username check sends nothing",
  async (label, value, error) => {
    const check = Promise.withResolvers<Response>();
    const requests = serve(({ path }) =>
      path === "/is-username-available" ? check.promise : Response.json({}),
    );
    const person = await fillSignUp({});
    await person.keyboard("{Enter}");
    await waitFor(() => expect(requests).toHaveLength(1));

    type(label, value);
    check.resolve(Response.json({ available: true }));

    expect(await screen.findByText(error)).toBeTruthy();
    expect(sentPasswords(requests, "/sign-up/email")).toEqual([]);
  },
);

test("after a refused submit, a valid field typed wrong shows no error until it loses focus", async () => {
  serve(() => Response.json({ available: true }));
  const person = await fillSignUp({ Password: "12345" });
  await person.keyboard("{Enter}");
  expect(await screen.findByText("Password must be at least 8 characters")).toBeTruthy();

  await person.type(screen.getByLabelText("Email"), "@");
  expect(screen.queryAllByText("Invalid email address")).toHaveLength(0);
  await person.tab();
  expect(screen.queryAllByText("Invalid email address")).toHaveLength(1);
});

test("no sign-up field shows an error while it is first typed", async () => {
  render(<SignUpForm />);
  const person = userEvent.setup();

  for (const label of ["Username", "Email", "Password"]) {
    const field = screen.getByLabelText(label);
    await person.type(field, "ab");
    expect(screen.queryAllByText(/must be|Invalid/)).toHaveLength(0);
    await person.clear(field);
    await person.type(field, label === "Email" ? "c@example.com" : "long enough");
  }
});

test("a Google sign-up the server refuses shows its text", async () => {
  serve(() => refuse(503, "Service Unavailable", { message: "Google sign-in is unavailable" }));
  render(
    <Toaster>
      <SignUpForm />
    </Toaster>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

  expect(await screen.findByText("Google sign-in is unavailable")).toBeTruthy();
});

test("a Google sign-in refused without a message shows the status text", async () => {
  serve(() => refuse(503, "Service Unavailable"));
  render(
    <Toaster>
      <SignInForm redirectTo="/dashboard" />
    </Toaster>,
  );

  fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));

  expect(await screen.findByText("Service Unavailable")).toBeTruthy();
});

for (const [name, submit] of [
  ["sign-in", signIn],
  ["sign-up", signUp],
] as const) {
  test(`a network failure during email ${name} shows safe feedback`, async () => {
    serve(({ path }) => {
      if (path === "/is-username-available") return Response.json({ available: true });
      throw new TypeError("Failed to fetch");
    });
    submit();
    expect(
      await screen.findByText("Couldn't connect. Check your connection and try again."),
    ).toBeTruthy();
    expect(navigations).toEqual([]);
  });
}

for (const page of ["sign-in", "sign-up"] as const) {
  test(`a network failure starting Google ${page} shows safe feedback`, async () => {
    serve(() => {
      throw new TypeError("Failed to fetch");
    });
    render(
      <Toaster>
        {page === "sign-in" ? <SignInForm redirectTo="/dashboard" /> : <SignUpForm />}
      </Toaster>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(
      await screen.findByText("Couldn't connect. Check your connection and try again."),
    ).toBeTruthy();
    expect(navigations).toEqual([]);
  });
}

test("a network failure checking a signup username shows safe feedback", async () => {
  serve(() => {
    throw new TypeError("Failed to fetch");
  });
  jest.useFakeTimers();
  render(<SignUpForm />);
  type("Username", "collector");
  await elapse(USERNAME_CHECK_MS);
  expect(
    await screen.findByText("Couldn't connect. Check your connection and try again."),
  ).toBeTruthy();
});

test("the password button says what it does next, with no pressed state to contradict it", () => {
  render(<SignInForm redirectTo="/dashboard" />);
  const button = screen.getByRole("button", { name: "Show password" });
  fireEvent.click(button);

  expect(button.getAttribute("aria-label")).toBe("Hide password");
  expect(button.getAttribute("aria-pressed")).toBeNull();
});

test("a screen reader can name the logo link above the sign-in forms", () => {
  render(<AuthHeading title="login" subtitle="welcome back" />);
  expect(screen.getByRole("link", { name: "myakiba home" })).toBeTruthy();
});
