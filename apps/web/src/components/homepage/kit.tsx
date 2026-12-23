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
import { extensionAvailability } from "@/lib/extension-availability";
import type { ExtensionAvailability } from "@/lib/extension-availability";
import { cn } from "@/lib/utils";

export const LEAD =
  "text-[1.625rem] leading-[1.18] font-medium tracking-[-0.028em] text-pretty md:text-[2rem] lg:text-[2.25rem]";

/** One part of the page: its name, one smaller line about it, then what it shows. */
export function Section({
  id,
  title,
  line,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly line?: string;
  readonly children: ReactNode;
}) {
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

/** One page of the app in its window. A small screen leaves the app's sidebar out. */
export function PageWindow({ name }: { readonly name: ShowcaseScreenName }) {
  return (
    <div className="home-window home-window-page">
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

export function Caption({
  title,
  children,
}: {
  readonly title: string;
  readonly children?: string;
}) {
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

function BoothFigure({
  item: { cube, Demo, title, caption },
  className,
  boothClassName,
}: {
  readonly item: BoothItem;
  readonly className?: string;
  readonly boothClassName?: string;
}) {
  return (
    <figure className={className}>
      <Booth cube={cube} className={boothClassName}>
        <DemoStage Demo={Demo} />
      </Booth>
      <figcaption className="mt-4 pr-4">
        <Caption title={title}>{caption}</Caption>
      </figcaption>
    </figure>
  );
}

/** Three cubes across. On a phone they sit in one row that swipes. */
export function BoothRow({
  items,
}: {
  readonly items: readonly [BoothItem, BoothItem, BoothItem];
}) {
  return (
    <div className="home-swipe mt-10 flex snap-x snap-mandatory gap-3 overflow-x-auto md:mt-14 xl:grid xl:grid-cols-3 xl:gap-5">
      {items.map((item) => (
        <BoothFigure
          key={item.title}
          item={item}
          className="w-[18.5rem] shrink-0 snap-start xl:w-auto xl:min-w-0"
          boothClassName="aspect-[358/360]"
        />
      ))}
    </div>
  );
}

/** Two cubes side by side, each with its caption under it. The tile's foot cuts the demo's window. */
export function BoothPair({ items }: { readonly items: readonly [BoothItem, BoothItem] }) {
  return (
    <div className="mt-10 grid gap-x-5 gap-y-10 md:mt-14 xl:grid-cols-2">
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
