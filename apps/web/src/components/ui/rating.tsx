"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import StarIcon from "@hugeicons/core-free-icons/StarIcon";
import * as React from "react";
import { cn } from "@/lib/utils";

const MAX_RATING = 10;

function Rating({
  rating,
  className,
  starClassName,
  onRatingChange,
  "aria-describedby": ariaDescribedBy,
  ...props
}: React.ComponentProps<"div"> & {
  /**
   * Current rating value (supports decimal values for partial stars)
   */
  rating: number;
  /**
   * Class name for the value span
   */
  starClassName?: string;
  onRatingChange: (rating: number) => void;
}) {
  const [hoveredRating, setHoveredRating] = React.useState<number | null>(null);
  const displayRating = hoveredRating ?? rating;
  const valueId = React.useId();

  const renderStars = () => {
    const stars = [];

    for (let i = 1; i <= MAX_RATING; i++) {
      const filled = displayRating >= i;
      const partiallyFilled = displayRating > i - 1 && displayRating < i;
      const fillPercentage = partiallyFilled ? (displayRating - (i - 1)) * 100 : 0;

      stars.push(
        <button
          key={i}
          type="button"
          tabIndex={0}
          aria-label={i === 1 ? "1 star" : `${i} stars`}
          aria-pressed={rating === i}
          // Touching hit areas of 24px, wider than the star, so hovering between stars keeps a star.
          className="relative cursor-pointer after:absolute after:-inset-0.5"
          onClick={() => onRatingChange(i)}
          onMouseEnter={() => setHoveredRating(i)}
          onMouseLeave={() => setHoveredRating(null)}
        >
          <HugeiconsIcon
            icon={StarIcon}
            data-slot="rating-star-empty"
            className="h-5 w-5 text-muted-foreground/30"
          />

          <span
            className="absolute inset-0 overflow-hidden"
            style={{
              width: filled ? "100%" : `${fillPercentage}%`,
            }}
          >
            <HugeiconsIcon
              icon={StarIcon}
              data-slot="rating-star-filled"
              className="h-5 w-5 fill-yellow-400 text-yellow-400"
            />
          </span>
        </button>,
      );
    }

    return stars;
  };

  return (
    <div
      data-slot="rating"
      role="group"
      aria-label="Rating"
      aria-describedby={[ariaDescribedBy, valueId].filter(Boolean).join(" ")}
      className={cn("flex flex-wrap items-center gap-2.5", className)}
      {...props}
    >
      <div className="flex items-center gap-1">{renderStars()}</div>
      <span
        id={valueId}
        data-slot="rating-value"
        className={cn("w-5 text-sm text-muted-foreground", starClassName)}
      >
        {displayRating.toFixed(1)}
      </span>
    </div>
  );
}

export { Rating };
