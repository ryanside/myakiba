import { expect, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider, useMutation } from "@tanstack/react-query";
import { act, render } from "@testing-library/react";
import { useInputsSinceOldestWaiting } from "./waiting-inputs";

const forever = () => new Promise<void>(() => {});

function Waiting() {
  return JSON.stringify(useInputsSinceOldestWaiting<string>("edits"));
}

function Dialog() {
  useMutation({ mutationFn: forever });
  return null;
}

test("a dialog that opens as an edit is sent updates no list of waiting edits while it renders", () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  const queryClient = new QueryClient();
  const page = (open: boolean) => (
    <QueryClientProvider client={queryClient}>
      <Waiting />
      {open && <Dialog />}
    </QueryClientProvider>
  );
  const { container, rerender } = render(page(false));

  act(() => {
    const edit = queryClient
      .getMutationCache()
      .build(queryClient, { mutationKey: ["edits"], mutationFn: forever });
    void edit.execute("an edit");
    rerender(page(true));
  });

  const logged = errors.mock.calls.map(([message]) => String(message));
  errors.mockRestore();
  expect(logged).toEqual([]);
  expect(container.textContent).toBe('["an edit"]');
});
