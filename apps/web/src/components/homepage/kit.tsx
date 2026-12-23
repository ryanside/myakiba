import type { ComponentType, CSSProperties, ReactNode } from "react";
import { PuzzleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "@tanstack/react-router";
import { useDemoTheme } from "@/components/demos/demo-props";
import type { DemoProps } from "@/components/demos/demo-props";
import { colorOf } from "@/components/homepage/chapters";
import { FramedScreen } from "@/components/homepage/framed-screen";
import type { CubeName } from "@/components/homepage/showcase/cubes";
import type { ShowcaseScreenName } from "@/components/showcase/screens";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import { extensionAvailability } from "@/lib/extension-availability";
import type { ExtensionAvailability } from "@/lib/extension-availability";
import { cn } from "@/lib/utils";

export const LEAD =
  "text-[1.625rem] leading-[1.18] font-medium tracking-[-0.028em] text-pretty md:text-[2.125rem] lg:text-[2.5rem]";

type SectionProps = {
  readonly id: string;
  readonly title: string;
  readonly line?: string;
  readonly children: ReactNode;
};

/** A part of the page that needs one demo only: its words stand beside it, on the side they are given.
    The tile stays under 560px, so its demo keeps the compact layout and grows with it. */
export function SplitSection({
  id,
  title,
  line,
  words,
  children,
}: SectionProps & { readonly words: "left" | "right" }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={cn(
        "home-section xl:grid xl:items-start xl:gap-10",
        words === "left"
          ? "xl:grid-cols-[minmax(0,1fr)_min(34.5rem,60%)]"
          : "xl:grid-cols-[min(34.5rem,60%)_minmax(0,1fr)] xl:[&>:first-child]:order-1",
      )}
    >
      <Lead id={`${id}-title`} title={title} line={line} />
      {children}
    </section>
  );
}

/** One part of the page: its name, one smaller line about it, then what it shows. */
export function Section({ id, title, line, children }: SectionProps) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="home-section">
      <Lead id={`${id}-title`} title={title} line={line} />
      {children}
    </section>
  );
}

function Lead({
  id,
  title,
  line,
}: {
  readonly id: string;
  readonly title: string;
  readonly line?: string | undefined;
}) {
  return (
    <div className="mb-8 md:mb-11">
      <h2 id={id} className={cn(LEAD, "max-w-[50rem] text-balance")}>
        {title}
      </h2>
      {line === undefined ? null : (
        <p className="mt-3 max-w-[44rem] text-[1.0625rem] leading-[1.45] tracking-[-0.012em] text-balance text-foreground/65 md:text-[1.1875rem]">
          {line}
        </p>
      )}
    </div>
  );
}

/** One page of the app in its window. A phone leaves it out: the demos before it show the same thing at
    a size that can be read there. */
export function PageWindow({
  name,
}: {
  readonly name: Extract<ShowcaseScreenName, "collection" | "orders">;
}) {
  if (useIsMobile()) return null;
  return (
    <div className={cn("home-window home-window-page mt-14", `home-window-${name}`)}>
      <FramedScreen name={name} />
    </div>
  );
}

/** A cube of the showcase with a demo standing in it. */
export function Booth({
  cube,
  className,
  children,
}: {
  readonly cube: CubeName;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      className={cn("home-booth", className)}
      style={{ "--booth": colorOf(cube) } as CSSProperties}
    >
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

function Caption({ title, children }: { readonly title: string; readonly children?: string }) {
  return (
    <>
      <h3 className="text-base font-medium tracking-[-0.01em] text-balance">{title}</h3>
      {children === undefined ? null : (
        <p className="mt-0.5 text-base tracking-[-0.01em] text-pretty text-foreground/65">
          {children}
        </p>
      )}
    </>
  );
}

export type BoothItem = {
  readonly cube: CubeName;
  readonly Demo: ComponentType<DemoProps>;
  readonly title: string;
  readonly caption?: string;
};

/** A cube with its caption under it. `inView` is false while a row that swipes shows only its edge. */
export function BoothFigure({
  item: { cube, Demo, title, caption },
  inView = true,
  className,
  boothClassName,
}: {
  readonly item: BoothItem;
  readonly inView?: boolean;
  readonly className?: string;
  readonly boothClassName?: string;
}) {
  return (
    <figure className={className}>
      <Booth cube={cube} className={boothClassName}>
        <DemoStage Demo={Demo} />
      </Booth>
      <figcaption
        className={cn(
          "mt-4 pr-4 transition-opacity duration-200 ease-out",
          !inView && "max-xl:opacity-0",
        )}
      >
        <Caption title={title}>{caption}</Caption>
      </figcaption>
    </figure>
  );
}

/** Two cubes side by side, each with its caption under it. The tile's foot cuts the demo's window. */
export function BoothPair({ items }: { readonly items: readonly [BoothItem, BoothItem] }) {
  return (
    <div className="grid gap-x-5 gap-y-10 xl:grid-cols-2">
      {items.map((item) => (
        <BoothFigure
          key={item.title}
          item={item}
          className="min-w-0"
          boothClassName="max-[613px]:aspect-[358/318] xl:aspect-[358/318]"
        />
      ))}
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
