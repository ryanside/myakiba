import { afterEach, beforeEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { USER, resetServer } from "../../../test/add-app";
import { DEFAULT_ORDER_FIELDS, DEFAULT_SHARED } from "./commit-input";
import type { CommitRow, Destination } from "./commit-input";

const { CommitButton } = await import("./commit-button");

const ROWS: readonly CommitRow[] = [
  { row: { itemId: "miku00000001", overrides: {}, selected: true }, title: "Miku" },
];
const COLLECTION: Destination = {
  ownership: { kind: "collection", shared: DEFAULT_SHARED },
  wishlist: false,
  lists: [],
};
const NEW_ORDER: Destination = {
  ownership: { kind: "order", order: { kind: "new", fields: DEFAULT_ORDER_FIELDS } },
  wishlist: false,
  lists: [],
};

beforeEach(() => {
  sessionStorage.clear();
  resetServer();
});
afterEach(cleanup);

function renderButton({
  destination = COLLECTION,
  emailVerified = true,
}: {
  readonly destination?: Destination;
  readonly emailVerified?: boolean;
} = {}) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CommitButton
        userId={USER.id}
        rows={ROWS}
        count={ROWS.length}
        destination={destination}
        emailVerified={emailVerified}
        loading={false}
        onIssues={() => {}}
        onCommitted={() => {}}
        onDone={() => {}}
      />
    </QueryClientProvider>,
  );
}

test.each([
  ["a commit", COLLECTION, true, "Add 1 to collection", "Add"],
  ["a blocked new Order", NEW_ORDER, false, "Verify your email to add items", "Create"],
] as const)(
  "%s holds its verb beside its whole label, and the whole label is its name",
  (_name, destination, emailVerified, label, verb) => {
    renderButton({ destination, emailVerified });
    const button = screen.getByRole("button", { name: label });
    const short = [...button.querySelectorAll('[aria-hidden="true"]')].filter(
      (element) => element.closest(".invisible") === null,
    );
    expect(short.map((element) => element.textContent)).toEqual([verb]);
    expect(button.getAttribute("aria-label")).toBeNull();
    expect(button.querySelector(`[title="${label}"]`)).not.toBeNull();
  },
);
