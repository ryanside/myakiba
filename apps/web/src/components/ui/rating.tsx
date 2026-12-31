"use client";

import { StarIcon } from "@/components/icons/star-icon";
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
  rating: number;
  starClassName?: string;
  onRatingChange: (rating: number) => void;
}) {
  const [previewedRating, setPreviewedRating] = React.useState<number | null>(null);
  const displayRating = previewedRating ?? rating;
  const valueId = React.useId();

  const renderStars = () => {
    const stars = [];

    for (let i = 1; i <= MAX_RATING; i++) {
      const filled = displayRating >= i;
      const partiallyFilled = displayRating > i - 1 && displayRating < i;
      const fillPercentage = partiallyFilled ? (displayRating - (i - 1)) * 100 : 0;

      stars.push(
        <div
          key={i}
          className="relative rounded-sm has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:outline-hidden"
        >
          <StarIcon data-slot="rating-star-empty" className="h-5 w-5 text-muted-foreground/30" />

          <span
            className="absolute inset-0 overflow-hidden"
            style={{
              width: filled ? "100%" : `${fillPercentage}%`,
            }}
          >
            <StarIcon data-slot="rating-star-filled" className="h-5 w-5 text-yellow-400" />
          </span>

          {[i - 0.5, i].map((score) => (
            <button
              key={score}
              type="button"
              tabIndex={0}
              aria-label={score === 1 ? "1 star" : `${score} stars`}
              aria-pressed={rating === score}
              className={cn(
                "absolute -inset-y-0.5 cursor-pointer outline-none",
                score === i ? "-right-0.5 left-1/2" : "right-1/2 -left-0.5",
              )}
              onClick={() => {
                setPreviewedRating(null);
                onRatingChange(score);
              }}
              onFocus={({ currentTarget, relatedTarget }) => {
                const isFromAnotherHalf = currentTarget
                  .closest('[data-slot="rating"]')
                  ?.contains(relatedTarget);
                if (isFromAnotherHalf) setPreviewedRating(score);
              }}
              onBlur={() => setPreviewedRating(null)}
              onMouseEnter={() => setPreviewedRating(score)}
              onMouseLeave={() => setPreviewedRating(null)}
            />
          ))}
        </div>,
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
        className={cn("w-5 text-sm text-muted-foreground tabular-nums", starClassName)}
      >
        {displayRating.toFixed(1)}
      </span>
    </div>
  );
}

export { Rating };
