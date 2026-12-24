import { afterEach, describe, expect, mock, test } from "bun:test";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Result } from "better-result";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import type { Saving } from "@/data/client";
import { WriteFailed } from "@/lib/errors/write-failed";
import { stubFetch } from "../../../test/app-route";
import { PopoverTagsCell } from "./popover-tags-cell";

afterEach(cleanup);

async function openTags(value: readonly string[], save = async (): Saving => Result.ok()) {
  stubFetch(() => Response.json(null));
  const onSubmit = mock((_tags: string[]) => save());
  const client = new QueryClient();
  const page = (tags: readonly string[]) => (
    <QueryClientProvider client={client}>
      <button type="button">Outside</button>
      <PopoverTagsCell value={tags} onSubmit={onSubmit} placeholder="Add">
        {tags.map((tag) => (
          <a key={tag} href="#tag">
            {tag}
          </a>
        ))}
      </PopoverTagsCell>
    </QueryClientProvider>
  );
  const { rerender } = render(page(value));
  const user = userEvent.setup({ delay: null });
  const trigger = screen.getByRole("button", { name: /edit tags$/i });
  await user.click(trigger);
  const field = await screen.findByRole<HTMLInputElement>("combobox", { name: "Tags" });
  await waitFor(() => expect(document.activeElement).toBe(field));
  const closed = () =>
    waitFor(() => expect(screen.queryByRole("combobox", { name: "Tags" })).toBeNull());
  const readAgain = (tags: readonly string[]) => rerender(page(tags));
  return {
    user,
    trigger,
    field,
    closed,
    readAgain,
    saved: () => onSubmit.mock.calls.map(([tags]) => tags),
  };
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

test.each([
  { item: "an untagged item", tags: [] },
  { item: "a tagged item", tags: ["grail"] },
])(
  "a tap that opens the tags of $item focuses the popover, so the phone's keyboard stays closed",
  async ({ tags }) => {
    stubFetch(() => Response.json(null));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PopoverTagsCell value={tags} onSubmit={async () => Result.ok()} placeholder="Add">
          {null}
        </PopoverTagsCell>
      </QueryClientProvider>,
    );
    const trigger = screen.getByRole("button", { name: /edit tags$/i });

    await userEvent.setup({ delay: null }).pointer({ keys: "[TouchA]", target: trigger });

    const popover = await screen.findByRole("dialog", { name: "Edit Tags" });
    await waitFor(() => expect(document.activeElement === popover).toBe(true));
  },
);

describe("tags whose save failed", () => {
  const failed = Result.err(new WriteFailed({ cause: new Error("Offline"), message: "Offline" }));
  const chip = (tag: string) => screen.queryByRole("button", { name: `Remove tag ${tag}` });
  const tagsField = () => screen.findByRole("combobox", { name: "Tags" });

  test("are in the editor when it opens again, and Done sends them again", async () => {
    const { user, trigger, closed, saved } = await openTags(["grail"], async () => failed);
    await user.keyboard("gift{Enter}bonus");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await closed();

    await user.click(trigger);
    await tagsField();
    expect(chip("gift")).toBeTruthy();
    expect(chip("bonus")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Done" }));

    await closed();
    expect(saved()).toEqual([
      ["grail", "gift", "bonus"],
      ["grail", "gift", "bonus"],
    ]);
  });

  test("are gone after Escape", async () => {
    const { user, trigger, closed, saved } = await openTags(["grail"], async () => failed);
    await user.keyboard("gift{Enter}");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await closed();
    await user.click(trigger);
    await tagsField();
    await user.keyboard("{Escape}");
    await closed();

    await user.click(trigger);
    await tagsField();
    expect(chip("grail")).toBeTruthy();
    expect(chip("gift")).toBeNull();
    expect(saved()).toHaveLength(1);
  });

  test("do not come back once the collector removed them", async () => {
    const { user, trigger, closed, saved } = await openTags(["grail"], async () => failed);
    await user.keyboard("gift{Enter}");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await closed();
    await user.click(trigger);
    await tagsField();
    await user.keyboard("{Backspace}");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await closed();

    await user.click(trigger);
    await tagsField();
    expect(chip("gift")).toBeNull();
    expect(saved()).toHaveLength(1);
  });

  test("do not come back over tags saved elsewhere since", async () => {
    const { user, trigger, closed, readAgain } = await openTags(["grail"], async () => failed);
    await user.keyboard("gift{Enter}");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await closed();
    readAgain(["grail", "bonus"]);

    await user.click(trigger);
    await tagsField();
    expect(chip("bonus")).toBeTruthy();
    expect(chip("gift")).toBeNull();
  });

  test("are sent again by an editor opened while they were still saving", async () => {
    const save = Promise.withResolvers<typeof failed>();
    const { user, trigger, closed, readAgain, saved } = await openTags(
      ["grail"],
      () => save.promise,
    );
    await user.keyboard("gift{Enter}");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await closed();
    readAgain(["grail", "gift"]);
    await user.click(trigger);
    await tagsField();
    readAgain(["grail"]);
    await act(async () => save.resolve(failed));
    expect(chip("gift")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Done" }));

    await closed();
    expect(saved()).toEqual([
      ["grail", "gift"],
      ["grail", "gift"],
    ]);
  });

  test("do not come back when a newer save removed them", async () => {
    const older = Promise.withResolvers<typeof failed>();
    const answers: Saving[] = [older.promise, Promise.resolve(Result.ok())];
    const { user, trigger, closed, readAgain, saved } = await openTags(
      ["grail"],
      async () => answers[saved().length - 1] ?? Result.ok(),
    );
    await user.keyboard("gift{Enter}");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await closed();
    readAgain(["grail", "gift"]);
    await user.click(trigger);
    await tagsField();
    await user.keyboard("{Backspace}");
    await user.click(screen.getByRole("button", { name: "Done" }));
    await closed();
    readAgain(["grail"]);
    await act(async () => older.resolve(failed));

    await user.click(trigger);
    await tagsField();
    expect(chip("gift")).toBeNull();
    expect(saved()).toEqual([["grail", "gift"], ["grail"]]);
  });
});
