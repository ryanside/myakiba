import { StarIcon } from "@/components/icons/star-icon";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useResourceMutation } from "@/data/client";
import { setWishlistMembership } from "@/data/resources/wishlist";

export function WishlistToggleButton({
  itemId,
  itemExternalId,
  isWishlisted,
}: {
  readonly itemId: string | undefined;
  readonly itemExternalId: number;
  readonly isWishlisted: boolean;
}): React.JSX.Element {
  const mutation = useResourceMutation(setWishlistMembership);
  const label = isWishlisted ? "Remove from Wishlist" : "Add to Wishlist";

  return (
    <Button
      type="button"
      variant="outline"
      aria-pressed={isWishlisted}
      disabled={itemId === undefined || mutation.isPending}
      onClick={
        itemId === undefined
          ? undefined
          : async () => {
              await mutation.run({ itemId, itemExternalId, wishlisted: !isWishlisted });
            }
      }
    >
      {mutation.isPending ? (
        <Spinner data-icon="inline-start" />
      ) : (
        <StarIcon
          className={isWishlisted ? "text-yellow-400" : "text-muted-foreground"}
          data-icon="inline-start"
          aria-hidden="true"
        />
      )}
      {label}
    </Button>
  );
}
