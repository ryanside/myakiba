import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import type { ReactNode } from "react";
import { EXTENSION_LISTINGS, EXTENSION_STORES } from "@/lib/extension-listings";
import { needsOwnBuild } from "@/lib/extension-availability";
import {
  EXTENSION_BUILD_GUIDE,
  EXTENSION_FAQ_ID,
  EXTENSION_UPDATE_FAQ_ID,
  STORE_NAMES,
} from "@/lib/extension-names";
import { Section } from "@/components/homepage/kit";
import { DISCORD_URL } from "@/components/homepage/links";
import type { ExtensionStore } from "@/lib/extension-listings";

const STORE_BROWSERS = {
  chromeWebStore: " for Chrome, Edge and other Chromium browsers",
  firefoxAddons: "",
} as const satisfies Record<ExtensionStore, string>;

const UNDER_REVIEW_TITLE = "The myakiba browser extension is under review";

function ExtensionInstallAnswer() {
  if (needsOwnBuild()) {
    return (
      <>
        This site needs its own build of the extension. The one in the stores works only on
        myakiba.app. <BuildGuideLink />
      </>
    );
  }
  const listed = EXTENSION_STORES.filter((store) => EXTENSION_LISTINGS[store] !== null);
  const reviewing = EXTENSION_STORES.filter((store) => EXTENSION_LISTINGS[store] === null);
  if (listed.length === 0) {
    return `${UNDER_REVIEW_TITLE}. It will be in ${reviewing.map((store) => STORE_NAMES[store]).join(" and ")} soon.`;
  }
  return (
    <>
      On a computer, install it
      {listed.map((store, i) => (
        <StoreLink key={store} store={store} first={i === 0} />
      ))}
      .{reviewing.map((store) => ` It is still under review at ${STORE_NAMES[store]}.`)}
    </>
  );
}

function ExtensionUpdateAnswer() {
  if (needsOwnBuild()) {
    return (
      <>
        This site uses its own build of the extension, which your browser does not update. Build it
        again from the site&apos;s current code, load it, then reload myakiba. <BuildGuideLink />
      </>
    );
  }
  return "Your browser updates the extension on its own. To update it now in Firefox, open the Add-ons Manager, open its gear menu and choose Check for Updates. In Chrome, open chrome://extensions, turn on Developer mode and click Update. Then reload myakiba.";
}

function BuildGuideLink() {
  return (
    <a
      href={EXTENSION_BUILD_GUIDE}
      target="_blank"
      rel="noreferrer"
      className="font-medium text-foreground hover:underline"
    >
      How to build it
    </a>
  );
}

function StoreLink({ store, first }: { readonly store: ExtensionStore; readonly first: boolean }) {
  return (
    <>
      {first ? " from " : ", or from "}
      <a
        href={EXTENSION_LISTINGS[store] ?? undefined}
        target="_blank"
        rel="noreferrer"
        className="font-medium text-foreground hover:underline"
      >
        {STORE_NAMES[store]}
      </a>
      {STORE_BROWSERS[store]}
    </>
  );
}

const FAQ_ITEMS: readonly {
  readonly id: string;
  readonly question: string;
  readonly answer: ReactNode;
}[] = [
  {
    id: "item-1",
    question: "Does myakiba use data from MFC?",
    answer:
      "Yes. When you add an item from its MFC page, the myakiba extension sends myakiba only what it needs from that page.",
  },
  {
    id: "faq-privacy",
    question: "Who can see my items?",
    answer:
      "Only you. Nobody else can see or change your items. Item pictures are stored at unlisted links and only load on myakiba.",
  },
  {
    id: EXTENSION_FAQ_ID,
    question: "How do I install the myakiba browser extension?",
    answer: <ExtensionInstallAnswer />,
  },
  {
    id: EXTENSION_UPDATE_FAQ_ID,
    question: "How do I update the myakiba browser extension?",
    answer: <ExtensionUpdateAnswer />,
  },
  {
    id: "item-2",
    question: "Is myakiba an MFC alternative?",
    answer:
      "myakiba is an alternative to MFC's manager. It does not aim to replace MFC's community, database, or marketplace features.",
  },
  {
    id: "item-3",
    question: "Who is myakiba for?",
    answer:
      "If MFC's manager feels limiting or your DIY spreadsheet is getting out of hand, give myakiba a try.",
  },
  {
    id: "item-4",
    question: "Is myakiba open source?",
    answer:
      "myakiba is open source! If you find a bug, want to add a feature, or have a request, the GitHub repo and Discord are the best places to start.",
  },
];

function openedFromLink(): string[] {
  const linked = window.location.hash.slice(1);
  return FAQ_ITEMS.some((item) => item.id === linked) ? [linked] : [];
}

export default function FAQsSection() {
  return (
    <Section id="faqs" title="Questions.">
      <Accordion defaultValue={openedFromLink()}>
        {FAQ_ITEMS.map((item) => (
          <AccordionItem key={item.id} id={item.id} value={item.id} className="scroll-mt-16">
            <AccordionTrigger className="cursor-pointer py-4 text-base **:data-[slot=accordion-trigger-icon]:mt-1">
              {item.question}
            </AccordionTrigger>
            <AccordionContent>
              <p className="max-w-[44rem] text-base leading-relaxed text-foreground/65">
                {item.answer}
              </p>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
      <p className="mt-6 text-base text-foreground/65">
        Something else?{" "}
        <a
          href={DISCORD_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-foreground hover:underline"
        >
          Ask on Discord
        </a>
      </p>
    </Section>
  );
}
