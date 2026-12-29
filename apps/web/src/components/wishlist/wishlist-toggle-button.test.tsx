import { expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WishlistToggleButton } from "./wishlist-toggle-button";

function starWhen(isWishlisted: boolean): Element | null {
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient()}>
      <WishlistToggleButton itemId="item-1" itemExternalId={123} isWishlisted={isWishlisted} />
    </QueryClientProvider>,
  );
  const star = screen
    .getByRole("button", { name: isWishlisted ? "Remove from Wishlist" : "Add to Wishlist" })
    .querySelector("svg");
  unmount();
  return star;
}

test("the Wishlist button draws its star whether the Item is on the Wishlist or not, and tells the two apart", () => {
  const off = starWhen(false);
  const on = starWhen(true);

  expect(off?.getAttribute("fill")).toBe("currentColor");
  expect(on?.getAttribute("fill")).toBe("currentColor");
  expect(on?.getAttribute("class")).not.toBe(off?.getAttribute("class"));
});
