import { ImageIcon } from "@/components/icons/image-icon";
import { PackageIcon } from "@/components/icons/package-icon";
import type { NavigateOptions } from "@tanstack/react-router";
import { createElement } from "react";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { toast } from "@/components/ui/toast";
import { recordDestination } from "@/components/record-link";
import type { CommitAnswer } from "./commit-button";
import { namedTargets, quoted } from "./commit-input";
import type { ChosenList, Ownership } from "./commit-input";

type Navigate = (target: NavigateOptions) => void | Promise<void>;

export type CommitOutcome = {
  readonly ownership: Ownership;
  readonly orderTitle: string | null;
  readonly wishlist: boolean;
  readonly lists: readonly ChosenList[];
  readonly answer: CommitAnswer;
};

export function commitView({ ownership, answer, wishlist, lists }: CommitOutcome): NavigateOptions {
  const { committed, orderId } = answer;
  switch (ownership.kind) {
    case "collection": {
      const ids = committed.flatMap(({ collectionId }) => (collectionId ? [collectionId] : []));
      return { to: "/collection", search: { ids } };
    }
    case "order":
      return orderId === null
        ? { to: "/orders" }
        : recordDestination({ kind: "order", id: orderId });
    case "none": {
      if (wishlist) return { to: "/wishlist" };
      const [list, ...otherLists] = lists;
      if (list !== undefined) {
        return otherLists.length === 0
          ? recordDestination({ kind: "list", id: list.id })
          : { to: "/lists" };
      }
      const [first, ...rest] = committed;
      return first !== undefined && rest.length === 0
        ? (recordDestination({
            kind: "item",
            id: first.itemId,
            externalId: first.externalId,
          }) as NavigateOptions)
        : { to: "/items" };
    }
  }
}

export function commitToastTitle(outcome: CommitOutcome): string {
  const { ownership, wishlist, lists, answer } = outcome;
  const count = answer.committed.length;
  switch (ownership.kind) {
    case "collection":
      return `Added ${count} to your collection`;
    case "order":
      return ownership.order.kind === "new" ? "Created order" : `Added ${count} to order`;
    case "none": {
      if (wishlist) return `Added ${count} to your Wishlist`;
      const targets = namedTargets(null, lists);
      return targets === null ? `Kept ${count} in Item Database` : `Added ${count} to ${targets}`;
    }
  }
}

export function commitToastDescription(outcome: CommitOutcome): string | undefined {
  const { ownership, orderTitle, wishlist, lists } = outcome;
  const isOwned = ownership.kind !== "none";
  if (!isOwned && !wishlist) return undefined;
  const targets = [
    isOwned && wishlist ? "on your Wishlist" : null,
    ...lists.map(({ title }) => `in ${quoted(title)}`),
  ]
    .filter((target) => target !== null)
    .join(" and ");
  const lines = [
    ownership.kind === "order" ? orderTitle : null,
    targets === "" ? null : `Also ${targets}.`,
  ].filter((line) => line !== null);
  return lines.length === 0 ? undefined : lines.join("\n");
}

export function focusMain() {
  document.querySelector<HTMLElement>("main")?.focus({ preventScroll: true });
}

export function showCommitToast(outcome: CommitOutcome, navigate: Navigate) {
  const open = async () => {
    toast.close(id);
    await navigate(commitView(outcome));
    focusMain();
  };
  const id = toast.add({
    type: "success",
    title: commitToastTitle(outcome),
    description: commitToastDescription(outcome),
    actionProps: { children: "View", onClick: open },
    data: {
      media: createElement(ImageThumbnail, {
        images: outcome.answer.committed.flatMap(({ image }) => (image ? [image] : [])),
        title: commitToastTitle(outcome),
        decorative: true,
        showRemainingCount: true,
        className:
          "size-12 shrink-0 rounded-inner outline-1 -outline-offset-1 outline-black/10 [--inset:calc(--spacing(3)+1px)] [--radius-outer:var(--radius-2xl)] dark:outline-white/10",
        fallbackIcon: createElement(outcome.ownership.kind === "order" ? PackageIcon : ImageIcon, {
          className: "size-5 text-muted-foreground",
          "aria-hidden": true,
        }),
      }),
    },
  });
}
