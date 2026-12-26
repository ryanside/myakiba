import BookmarkAdd01Icon from "@hugeicons/core-free-icons/BookmarkAdd01Icon";
import PackageAddIcon from "@hugeicons/core-free-icons/PackageAddIcon";
import PuzzleIcon from "@hugeicons/core-free-icons/PuzzleIcon";
import { HugeiconsIcon } from "@hugeicons/react";
import type { IconSvgElement } from "@hugeicons/react";
import { DemoStage } from "@/components/homepage/demos";
import { Booth, Section } from "@/components/homepage/kit";
import { extensionAvailability, needsOwnBuild } from "@/lib/extension-availability";
import { EXTENSION_LISTINGS, EXTENSION_STORES } from "@/lib/extension-listings";
import type { ExtensionStore } from "@/lib/extension-listings";
import { EXTENSION_BUILD_GUIDE } from "@/lib/extension-names";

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

function installStep(): Pick<Step, "rest" | "href"> {
  if (needsOwnBuild()) {
    return {
      rest: "built for this site. The one in the stores works only on myakiba.app.",
      href: EXTENSION_BUILD_GUIDE,
    };
  }
  const availability = extensionAvailability();
  return {
    rest: installWhere(),
    href: availability.kind === "listed" ? availability.url : null,
  };
}

export function HowItWorks() {
  const steps: readonly Step[] = [
    { icon: PuzzleIcon, lead: "Install the myakiba extension", ...installStep() },
    ...PICK_AND_ADD,
  ];
  return (
    <Section
      id="how-it-works"
      title="How it works."
      line="Item details come from MyFigureCollection (MFC)."
    >
      <Booth cube="How it works" className="md:px-6 md:pt-6 md:pb-8">
        <DemoStage demo="pick" className="home-pick" />
      </Booth>
      <ol className="mt-8 grid gap-x-8 gap-y-6 md:grid-cols-3">
        {steps.map((step) => (
          <li
            key={step.lead}
            className="text-base tracking-[-0.01em] text-pretty text-foreground/65"
          >
            <HugeiconsIcon icon={step.icon} className="mb-2.5 size-5 text-foreground" />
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
    </Section>
  );
}
