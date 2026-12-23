import { afterEach, expect, mock, test } from "bun:test";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Result } from "better-result";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import { stubFetch } from "../../../test/app-route";
import { PopoverTagsCell } from "./popover-tags-cell";

afterEach(cleanup);

async function openTags(value: readonly string[]) {
  stubFetch(() => Response.json(null));
  const onSubmit = mock(async (_tags: string[]) => Result.ok());
  render(
    <QueryClientProvider client={new QueryClient()}>
      <button type="button">Outside</button>
      <PopoverTagsCell value={value} onSubmit={onSubmit} placeholder="Add">
        {value.map((tag) => (
          <a key={tag} href="#tag">
            {tag}
          </a>
        ))}
      </PopoverTagsCell>
    </QueryClientProvider>,
  );
  const user = userEvent.setup({ delay: null });
  const trigger = screen.getByRole("button", { name: /edit tags$/i });
  await user.click(trigger);
  const field = await screen.findByRole<HTMLInputElement>("combobox", { name: "Tags" });
  await waitFor(() => expect(document.activeElement).toBe(field));
  const closed = () =>
    waitFor(() => expect(screen.queryByRole("combobox", { name: "Tags" })).toBeNull());
  return { user, trigger, field, closed, saved: () => onSubmit.mock.calls.map(([tags]) => tags) };
}

test("leaving the popover saves its tags once, with the one still being typed", async () => {
  const { user, closed, saved } = await openTags(["grail"]);
  await user.keyboard("gift{Enter} bonus box ");
  expect(saved()).toEqual([]);

  await user.click(screen.getByRole("button", { name: "Outside" }));

  await closed();
  expect(saved()).toEqual([["grail", "gift", "bonus box"]]);
});

test("Escape closes the popover without saving and gives focus back, and it opens on the saved tags again", async () => {
  const { user, trigger, closed, saved } = await openTags(["grail"]);
  await user.keyboard("gift{Enter}bon{Escape}");
  await closed();

  expect(saved()).toEqual([]);
  expect(document.activeElement).toBe(trigger);
  await user.keyboard("{Enter}");
  const field = await screen.findByRole<HTMLInputElement>("combobox", { name: "Tags" });
  expect(field.value).toBe("");
  expect(screen.queryByRole("button", { name: "Remove tag gift" })).toBeNull();
});

test("Done saves nothing when the tags are as they were", async () => {
  const { user, closed, saved } = await openTags(["grail"]);
  await user.keyboard("gift{Enter}{Backspace}");
  await user.click(screen.getByRole("button", { name: "Done" }));

  await closed();
  expect(saved()).toEqual([]);
});

test("a saved item takes as many tags as the server does, and then the field says why it takes no more", async () => {
  const tags = Array.from({ length: WRITE_LIMITS.tags - 1 }, (_, index) => `tag ${index}`);
  const { user, field, closed, saved } = await openTags(tags);
  expect(screen.queryByText(/^Up to/)).toBeNull();

  await user.keyboard("last{Enter}");
  const limit = screen.getByText("Up to 100 tags. Remove one to add another.");
  expect(field.getAttribute("aria-describedby")).toBe(limit.id);
  await user.keyboard("more");
  await user.click(screen.getByRole("button", { name: "Done" }));

  await closed();
  expect(saved()).toEqual([[...tags, "last"]]);
});

test("a tag at the longest length the server takes says so where it is typed", async () => {
  const { user } = await openTags([]);
  await user.paste("a".repeat(WRITE_LIMITS.tag - 1));
  expect(screen.queryByText(/^Up to/)).toBeNull();

  await user.keyboard("a");

  expect(screen.getByText("Up to 100 characters in one tag.")).toBeTruthy();
});
