import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ChangelogCoverImage } from "./changelog-mdx";

afterEach(cleanup);

test.each(["load", "error"] as const)(
  "a cover is hidden until its %s event, then shows its picture or its alt text",
  (event) => {
    // With no address, only the event below settles the picture.
    render(<ChangelogCoverImage alt="The new Orders page" />);
    const cover = screen.getByAltText("The new Orders page");
    expect(cover.classList.contains("opacity-0")).toBe(true);
    fireEvent[event](cover);
    expect(cover.classList.contains("opacity-0")).toBe(false);
  },
);
