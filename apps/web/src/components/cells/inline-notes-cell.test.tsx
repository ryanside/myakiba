import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Result } from "better-result";
import { useState } from "react";
import { WriteFailed } from "@/lib/errors/write-failed";
import { InlineNotesCell } from "./inline-notes-cell";

afterEach(cleanup);

function openNotes({ initial = "", fails = false } = {}) {
  const saves: string[] = [];
  function Notes() {
    const [value, setValue] = useState(initial);
    return (
      <>
        <InlineNotesCell
          value={value}
          onSubmit={async (next) => {
            saves.push(next);
            if (fails)
              return Result.err(
                new WriteFailed({ cause: new Error("Offline"), message: "Offline" }),
              );
            setValue(next);
            return Result.ok();
          }}
        />
        <button type="button">Elsewhere</button>
      </>
    );
  }
  render(<Notes />);
  return { saves, user: userEvent.setup() };
}

const preview = () => screen.getByRole("button", { name: /, edit Notes$/ });
const editor = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Notes" });

test("Enter adds a line, and leaving the field saves every line", async () => {
  const { saves, user } = openNotes();
  expect(preview().textContent).toBe("Add notes");

  await user.click(preview());
  await user.keyboard("First{Enter}Second");
  expect(saves).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Elsewhere" }));

  expect(saves).toEqual(["First\nSecond"]);
  expect(preview().textContent).toBe("First\nSecond");
});

test("by keyboard alone, Ctrl+Enter saves and Escape does not, and focus returns to the text", async () => {
  const { saves, user } = openNotes({ initial: "Kept" });

  await user.tab();
  await user.keyboard("{Enter}");
  await user.keyboard(" and more{Control>}{Enter}{/Control}");
  await waitFor(() => expect(saves).toEqual(["Kept and more"]));
  expect(document.activeElement).toBe(preview());

  await user.keyboard("{Enter}");
  await user.keyboard(" dropped{Escape}");
  expect(saves).toEqual(["Kept and more"]);
  expect(document.activeElement).toBe(preview());
  expect(preview().textContent).toBe("Kept and more");
});

test("a failed save keeps the typed text in the editor and leaves focus where it went", async () => {
  const { saves, user } = openNotes({ initial: "Old", fails: true });
  await user.click(preview());
  await user.keyboard(" and a long paragraph");
  const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
  await user.click(elsewhere);

  await waitFor(() => expect(editor().value).toBe("Old and a long paragraph"));
  expect(document.activeElement).toBe(elsewhere);
  expect(saves).toEqual(["Old and a long paragraph"]);
});

test("notes of only spaces clear the field", async () => {
  const { saves, user } = openNotes({ initial: "Old" });
  await user.click(preview());
  await user.clear(editor());
  await user.keyboard("  ");
  await user.click(screen.getByRole("button", { name: "Elsewhere" }));
  expect(saves).toEqual([""]);
});
