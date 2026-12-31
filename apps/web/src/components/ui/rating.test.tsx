import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Rating } from "./rating";

function renderRating(rating: number) {
  const picked: number[] = [];
  render(<Rating rating={rating} onRatingChange={(next) => picked.push(next)} />);
  return { user: userEvent.setup(), picked };
}

const star = (name: string) => screen.getByRole("button", { name });

function shown() {
  const fills = [...document.querySelectorAll('[data-slot="rating-star-filled"]')].map((filled) =>
    Number.parseFloat(filled.parentElement?.style.width ?? ""),
  );
  return {
    stars: Math.round(fills.reduce((sum, width) => sum + width, 0)) / 100,
    number: document.querySelector('[data-slot="rating-value"]')?.textContent,
  };
}

test("the left half of a star picks a half score and the right half a whole one", async () => {
  const { user, picked } = renderRating(0);

  for (const name of ["0.5 stars", "1 star", "8.5 stars", "9 stars", "10 stars"]) {
    await user.click(star(name));
  }

  expect(picked).toEqual([0.5, 1, 8.5, 9, 10]);
  expect(screen.getAllByRole("button")).toHaveLength(20);
});

test("hovering a half shows its score, and leaving shows the saved one again", async () => {
  const { user, picked } = renderRating(7.3);
  expect(shown()).toEqual({ stars: 7.3, number: "7.3" });

  await user.hover(star("8.5 stars"));
  expect(shown()).toEqual({ stars: 8.5, number: "8.5" });
  await user.hover(star("3 stars"));
  expect(shown()).toEqual({ stars: 3, number: "3.0" });

  await user.unhover(star("3 stars"));
  expect(shown()).toEqual({ stars: 7.3, number: "7.3" });
  expect(picked).toEqual([]);
});

test("only the saved half is pressed", () => {
  renderRating(8.5);

  const pressed = screen.getAllByRole("button", { pressed: true });
  expect(pressed.map((button) => button.getAttribute("aria-label"))).toEqual(["8.5 stars"]);
});

test("Tab reaches each half in order, and Enter or Space picks it", async () => {
  const { user, picked } = renderRating(0);

  await user.tab();
  await user.keyboard("{Enter}");
  await user.tab();
  await user.tab();
  await user.keyboard(" ");

  expect(document.activeElement).toBe(star("1.5 stars"));
  expect(picked).toEqual([0.5, 1.5]);
});
