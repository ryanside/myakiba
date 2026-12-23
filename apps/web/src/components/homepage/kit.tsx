import type { ComponentType, ReactNode } from "react";
import { PuzzleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "@tanstack/react-router";
import { Backdrop } from "@/components/homepage/backdrop/backdrop";
import { useDemoTheme } from "@/components/demos/demo-props";
import type { DemoProps } from "@/components/demos/demo-props";
import { useVariant } from "@/components/homepage/variants";
import { SignGround } from "@/components/homepage/sign-ground";
import type { SignColor } from "@/components/homepage/sign-ground";
import { Button } from "@/components/ui/button";
import { extensionAvailability } from "@/lib/extension-availability";
import type { ExtensionAvailability } from "@/lib/extension-availability";
import { cn } from "@/lib/utils";

/** The inset content keeps from the frame's sides. */
export const INSET = "px-5 md:px-10 lg:px-16";

export function HomeSection({
  id,
  labelledBy,
  scene,
  tone,
  className,
  children,
}: {
  readonly id?: string;
  readonly labelledBy: string;
  /** What stands behind the whole section, from edge to edge. */
  readonly scene?: ReactNode;
  /** How bright the scene is when it does not follow the page: a lit shop at night, a dark hall by
      day. The heading takes the ink that reads on it. */
  readonly tone?: "light" | "dark";
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      data-scene={scene === undefined ? undefined : ""}
      data-tone={tone}
      className={cn("home-section", id !== undefined && "scroll-mt-12")}
    >
      {scene === undefined ? null : <Backdrop>{scene}</Backdrop>}
      <div className={cn("home-frame", className)}>{children}</div>
    </section>
  );
}

export const HEADING =
  "text-[1.75rem] leading-[1.12] font-medium tracking-[-0.03em] text-balance md:text-4xl md:leading-[1.08] lg:text-[2.75rem]";

/** A section's name and one line about it, centred over what follows or split across it. */
export function SectionHead({
  id,
  title,
  align,
  className,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly align: "center" | "split";
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      data-section-head
      className={cn(
        INSET,
        "pt-16 pb-9 md:pt-24 md:pb-12 lg:pt-28 lg:pb-14",
        align === "center"
          ? "mx-auto max-w-4xl md:text-center"
          : "grid gap-x-12 gap-y-3 lg:grid-cols-12 lg:items-end",
        className,
      )}
    >
      <h2 id={id} className={cn(HEADING, align === "split" && "max-w-xl lg:col-span-7")}>
        {title}
      </h2>
      <p
        className={cn(
          "text-base text-pretty text-muted-foreground md:text-lg",
          align === "center"
            ? "mt-3 text-balance md:mx-auto md:mt-4 md:max-w-2xl"
            : "max-w-md lg:col-span-4 lg:col-start-9",
        )}
      >
        {children}
      </p>
    </div>
  );
}

/** A lit ground that crops whatever stands on it. */
export function Tile({
  sign,
  className,
  children,
}: {
  readonly sign: SignColor;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const effect = useVariant("effect");
  return (
    <div className={cn("home-tile", className)}>
      <SignGround key={effect} color={sign} />
      {children}
    </div>
  );
}

/** A demo that grows with its tile. A box under 560px wide shows the demo's compact layout. */
export function DemoStage({
  Demo,
  className,
}: {
  readonly Demo: ComponentType<DemoProps>;
  readonly className?: string;
}) {
  const theme = useDemoTheme();
  return (
    <div data-ss-fill className={className}>
      <Demo theme={theme} />
    </div>
  );
}

export function Caption({
  title,
  children,
}: {
  readonly title: string;
  readonly children?: string;
}) {
  return (
    <>
      <h3 className="text-base font-medium text-balance">{title}</h3>
      {children === undefined ? null : (
        <p className="mt-1 text-base text-pretty text-muted-foreground">{children}</p>
      )}
    </>
  );
}

export type TileItem = {
  readonly sign: SignColor;
  readonly Demo: ComponentType<DemoProps>;
  readonly title: string;
  readonly caption?: string;
};

/** Three tiles across. On a phone they sit in one row that swipes. */
export function TileRow({
  tiles,
  className,
}: {
  readonly tiles: readonly [TileItem, TileItem, TileItem];
  readonly className?: string;
}) {
  return (
    <div
      className={cn(
        INSET,
        "flex snap-x snap-mandatory scroll-px-5 gap-3 overflow-x-auto pb-16 md:scroll-px-10 md:pb-24 lg:grid lg:grid-cols-3 lg:gap-6 lg:pb-28",
        className,
      )}
    >
      {tiles.map(({ sign, Demo, title, caption }) => (
        <figure key={title} className="w-[18.5rem] shrink-0 snap-start lg:w-auto lg:min-w-0">
          <Tile sign={sign} className="aspect-[358/344]">
            <DemoStage Demo={Demo} />
          </Tile>
          <figcaption className="mt-5 pr-4">
            <Caption title={title}>{caption}</Caption>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

/** Two tiles side by side, each with its caption under it. */
export function TilePair({ tiles }: { readonly tiles: readonly [TileItem, TileItem] }) {
  return (
    <div className={cn(INSET, "grid gap-x-6 gap-y-10 py-16 md:py-24 lg:grid-cols-2 lg:py-28")}>
      {tiles.map(({ sign, Demo, title, caption }) => (
        <figure key={title} className="min-w-0">
          <Tile sign={sign} className="lg:h-[33rem]">
            <DemoStage Demo={Demo} />
          </Tile>
          <figcaption className="mt-5 pr-4">
            <Caption title={title}>{caption}</Caption>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

/** Half words, half tile, both flush with the frame. */
export function Split({
  sign,
  Demo,
  className,
  children,
}: {
  readonly sign: SignColor;
  readonly Demo: ComponentType<DemoProps>;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid lg:grid-cols-2">
      <div
        className={cn(
          INSET,
          "flex flex-col gap-3 py-12 md:py-16 lg:justify-center lg:gap-4 lg:py-20",
        )}
      >
        {children}
      </div>
      <Tile sign={sign} className={className}>
        <DemoStage Demo={Demo} className="ml-auto max-w-[34.75rem]" />
      </Tile>
    </div>
  );
}

export function StartActions({ className }: { readonly className?: string }) {
  return (
    <div className={cn("flex shrink-0 flex-wrap items-center gap-2", className)}>
      <Button size="lg" render={<Link to="/signup" />} nativeButton={false}>
        Get started
      </Button>
      <InstallAction />
    </div>
  );
}

function listingFor(availability: ExtensionAvailability): string | null {
  switch (availability.kind) {
    case "listed":
      return availability.url;
    case "in_review":
      return availability.alternative?.url ?? null;
    case "unsupported":
      return null;
  }
}

export function InstallAction() {
  const listing = listingFor(extensionAvailability());
  return (
    <Button
      variant="ghost"
      size="lg"
      render={(props) =>
        listing === null ? (
          <a {...props} href="#how-it-works">
            {props.children}
          </a>
        ) : (
          <a {...props} href={listing} target="_blank" rel="noreferrer">
            {props.children}
          </a>
        )
      }
      nativeButton={false}
      className="bg-background/55 backdrop-blur-md hover:bg-background/85 dark:bg-white/10 dark:hover:bg-white/15"
    >
      {listing === null ? (
        "How it works"
      ) : (
        <>
          <HugeiconsIcon icon={PuzzleIcon} data-icon="inline-start" className="size-4" />
          Install extension
          <span className="sr-only"> (opens in a new tab)</span>
        </>
      )}
    </Button>
  );
}
