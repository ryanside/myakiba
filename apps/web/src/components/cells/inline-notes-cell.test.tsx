import { afterEach, expect, test } from "bun:test";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Result } from "better-result";
import { useState } from "react";
import type { Saving } from "@/data/client";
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

test.each([
  ["Ctrl+Enter", "Control", " and more", ["Kept and more"]],
  ["Cmd+Enter", "Meta", " and more", ["Kept and more"]],
  ["Ctrl+Enter on unchanged text", "Control", "", []],
  ["Cmd+Enter on unchanged text", "Meta", "", []],
])("%s closes the editor and does not open it again", async (_keys, modifier, typed, saved) => {
  const { saves, user } = openNotes({ initial: "Kept" });
  await user.click(preview());
  await user.keyboard(`${typed}{${modifier}>}{Enter}{/${modifier}}`);

  await waitFor(() => expect(saves).toEqual(saved));
  expect(screen.queryByRole("textbox", { name: "Notes" })).toBeNull();
  expect(document.activeElement).toBe(preview());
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

/** Holds each save until it is answered. The value shows the last save still waiting, as an Order's does. */
function openHeldNotes(saved: string) {
  const answers: ((saved: Awaited<Saving>) => void)[] = [];
  function Notes() {
    const [waiting, setWaiting] = useState<readonly string[]>([]);
    return (
      <InlineNotesCell
        value={waiting.at(-1) ?? saved}
        onSubmit={async (next) => {
          setWaiting((texts) => [...texts, next]);
          const answer = await new Promise<Awaited<Saving>>((resolve) => {
            answers.push(resolve);
          });
          setWaiting((texts) => texts.filter((text) => text !== next));
          return answer;
        }}
      />
    );
  }
  render(<Notes />);
  return { answers, user: userEvent.setup() };
}

test("a failed save does not bring its older text back over a newer save", async () => {
  const { answers, user } = openHeldNotes("");
  await user.click(preview());
  await user.keyboard("Older{Control>}{Enter}{/Control}");
  await user.click(preview());
  await user.keyboard(" and newer{Control>}{Enter}{/Control}");
  expect(answers).toHaveLength(2);

  const cause = new Error("Offline");
  await act(async () => answers[0]?.(Result.err(new WriteFailed({ cause, message: "Offline" }))));

  expect(screen.queryByRole("textbox", { name: "Notes" })).toBeNull();
  expect(preview().textContent).toBe("Older and newer");

  await act(async () => answers[1]?.(Result.err(new WriteFailed({ cause, message: "Offline" }))));
  expect(editor().value).toBe("Older and newer");
});

test("a failed draft that came back is not saved by leaving it, only by a key that saves", async () => {
  const { saves, user } = openNotes({ initial: "Old", fails: true });
  await user.click(preview());
  await user.keyboard(" and new");
  const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
  await user.click(elsewhere);
  await waitFor(() => expect(editor().value).toBe("Old and new"));

  await user.click(editor());
  await user.click(elsewhere);
  expect(editor().value).toBe("Old and new");
  expect(saves).toEqual(["Old and new"]);

  await user.click(editor());
  await user.keyboard("{Control>}{Enter}{/Control}");
  await waitFor(() => expect(saves).toEqual(["Old and new", "Old and new"]));

  await waitFor(() => expect(editor().value).toBe("Old and new"));
  await user.click(editor());
  await user.keyboard("er");
  await user.click(elsewhere);
  await waitFor(() => expect(saves).toHaveLength(3));
  expect(saves[2]).toBe("Old and newer");
});

test("Escape drops a failed draft that came back", async () => {
  const { saves, user } = openNotes({ initial: "Old", fails: true });
  await user.click(preview());
  await user.keyboard(" and new{Control>}{Enter}{/Control}");
  await waitFor(() => expect(editor().value).toBe("Old and new"));

  await user.click(editor());
  await user.keyboard("{Escape}");
  expect(preview().textContent).toBe("Old");
  expect(saves).toEqual(["Old and new"]);
});

test("notes opened again while their save waits are kept when that save fails", async () => {
  const { answers, user } = openHeldNotes("Old");
  await user.click(preview());
  await user.keyboard(" and new{Control>}{Enter}{/Control}");
  await user.click(preview());
  const cause = new Error("Offline");
  await act(async () =>
    answers[0]?.(Result.err(new WriteFailed({ cause, message: cause.message }))),
  );

  await user.tab();
  expect(editor().value).toBe("Old and new");
  expect(answers).toHaveLength(1);
});

test("notes of only spaces clear the field", async () => {
  const { saves, user } = openNotes({ initial: "Old" });
  await user.click(preview());
  await user.clear(editor());
  await user.keyboard("  ");
  await user.click(screen.getByRole("button", { name: "Elsewhere" }));
  expect(saves).toEqual([""]);
});
