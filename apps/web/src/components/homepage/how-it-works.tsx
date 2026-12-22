import { BookmarkAdd01Icon, PackageAddIcon, PuzzleIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { IconSvgElement } from "@hugeicons/react";
import { PickToAddDemo } from "@/components/demos/pick-to-add";
import { DemoStage, HomeSection, SectionHead, Tile } from "@/components/homepage/kit";
import { extensionAvailability } from "@/lib/extension-availability";
import { EXTENSION_LISTINGS, EXTENSION_STORES } from "@/lib/extension-listings";
import type { ExtensionStore } from "@/lib/extension-listings";

type Step = {
  readonly icon: IconSvgElement;
  readonly lead: string;
  readonly rest: string;
  readonly href: string | null;
};

const BROWSER_NAMES = {
  chromeWebStore: "Chrome",
  firefoxAddons: "Firefox",
} as const satisfies Record<ExtensionStore, string>;

function browsers(stores: readonly ExtensionStore[]): string {
  return stores.map((store) => BROWSER_NAMES[store]).join(" or ");
}

/** Which browsers install the extension now, and which still wait on store review. */
function installWhere(): string {
  const listed = EXTENSION_STORES.filter((store) => EXTENSION_LISTINGS[store] !== null);
  const reviewing = EXTENSION_STORES.filter((store) => EXTENSION_LISTINGS[store] === null);
  if (listed.length === 0) {
    return `in ${browsers(reviewing)} on a computer, once it passes store review.`;
  }
  const later = reviewing.length === 0 ? "" : ` ${browsers(reviewing)} is in review.`;
  return `in ${browsers(listed)} on a computer.${later}`;
}

const PICK_AND_ADD: readonly Step[] = [
  {
    icon: BookmarkAdd01Icon,
    lead: "Pick an item",
    rest: "on its MFC page.",
    href: null,
  },
  {
    icon: PackageAddIcon,
    lead: "Add it",
    rest: "to your collection, an order, your wishlist or a list.",
    href: null,
  },
];

export function HowItWorks() {
  const availability = extensionAvailability();
  const steps: readonly Step[] = [
    {
      icon: PuzzleIcon,
      lead: "Install the myakiba extension",
      rest: installWhere(),
      href: availability.kind === "listed" ? availability.url : null,
    },
    ...PICK_AND_ADD,
  ];
  return (
    <HomeSection id="how-it-works" labelledBy="how-it-works-title">
      <SectionHead id="how-it-works-title" title="How it works." align="center">
        Item details come from MyFigureCollection (MFC), so you never type them in.
      </SectionHead>
      <Tile sign="yellow" className="md:p-6 lg:px-16 lg:pt-10 lg:pb-12">
        <div aria-hidden className="home-paving" />
        <DemoStage Demo={PickToAddDemo} />
      </Tile>
      <ol className="grid border-t border-(--home-rule) max-md:divide-y md:grid-cols-3 md:divide-x">
        {steps.map((step) => (
          <li
            key={step.lead}
            className="border-(--home-rule) px-5 py-6 text-base text-pretty text-muted-foreground md:px-8 md:py-9 lg:px-16 lg:[&:not(:first-child)]:px-10"
          >
            <HugeiconsIcon icon={step.icon} className="mb-3 size-5 text-(--home-node)" />
            <span className="font-medium text-foreground">
              {step.href === null ? (
                step.lead
              ) : (
                <a
                  href={step.href}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-sm underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {step.lead}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
            </span>{" "}
            {step.rest}
          </li>
        ))}
      </ol>
    </HomeSection>
  );
}
