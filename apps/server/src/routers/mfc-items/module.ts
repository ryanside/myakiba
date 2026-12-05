import type { ItemUpload } from "@myakiba/contracts/mfc-items/schema";
import type { MfcItemId } from "@myakiba/mfc/page";
import { Result, panic } from "better-result";
import { command } from "@/domain/kernel";
import { MfcItemNotPersisted } from "@/lib/errors/mfc-item-not-persisted";
import { MfcPageRejected } from "@/lib/errors/mfc-page-rejected";
import { StoreItemPictureFailed } from "@/lib/errors/store-item-picture-failed";
import { ItemDatabaseFull } from "@/lib/errors/item-database-full";
import {
  addMfcItemIfMissing,
  findMfcItem,
  itemDatabaseIsFull,
  refreshItem,
} from "@/lib/item-database";
import type { SelectionCounts } from "@/lib/item-database";
import type { PictureOutcome } from "@/lib/item-images";
import {
  pictureLog,
  readMfcItemPage,
  readPagePicture,
  refusedPageLog,
  reservePagePicture,
  storePagePicture,
} from "@/lib/mfc-item-ingest";

type Saved = { readonly itemId: string; readonly mfcItemId: MfcItemId };

/** `existing` is an Item its sender already held that the page left as it was. */
type IngestResult =
  | (Saved & { readonly saved: "existing" })
  | (Saved & { readonly saved: "created"; readonly picture: PictureOutcome })
  | (Saved & {
      readonly saved: "refreshed";
      readonly picture: PictureOutcome;
      readonly selections: SelectionCounts;
    });

export const MfcItems = {
  ingest: command(
    {
      action: "mfc_items.ingest",
      failure: "Failed to save item",
      // Neither failure has a fallback, so each answers the logged 500.
      operational: [StoreItemPictureFailed, MfcItemNotPersisted],
      before: async (scope, input: ItemUpload) => {
        const id = input.mfcItemId as MfcItemId;
        const held = await findMfcItem(scope.tx, scope.viewer, id);
        // A pick of an Item already held adds none, so the cap never refuses it.
        if (held === undefined && (await itemDatabaseIsFull(scope.tx, scope.viewer))) {
          scope.log.set({ mfc: { itemId: id, outcome: "database_full" } });
          return Result.err(new ItemDatabaseFull());
        }
        const read = await readMfcItemPage(id, input);
        if (read.isErr()) {
          scope.log.set({ mfc: refusedPageLog(read.error) });
          return Result.err(new MfcPageRejected({ problem: read.error.problem.kind }));
        }
        const page = read.value;
        return scope.proceed({ page, picture: await readPagePicture(page, input.picture) });
      },
      reserve: (tx, viewer, pending) => reservePagePicture(tx, viewer, pending),
      store: (reserved) => storePagePicture(reserved),
    },
    async (scope, { page, picture }) => {
      const id = page.mfcItemId;
      const ensured = await addMfcItemIfMissing(scope.tx, scope.viewer, page, picture);
      if (ensured.isErr()) {
        if (ensured.error._tag === "ItemDatabaseFull") {
          scope.log.set({ mfc: { itemId: id, outcome: "database_full" } });
        }
        return ensured;
      }
      const { itemId } = ensured.value;
      const mfc = { itemId: id, contentLabel: page.contentLabel, warnings: page.warnings };
      if (ensured.value.created) {
        const outcome = ensured.value.picture;
        scope.log.set({
          mfc: { ...mfc, outcome: "created", picture: pictureLog(picture, outcome) },
        });
        return Result.ok<IngestResult>({
          saved: "created",
          itemId,
          mfcItemId: id,
          picture: outcome,
        });
      }
      const refreshed = await refreshItem(scope.tx, scope.viewer, itemId, page, picture);
      if (refreshed.isErr())
        panic(
          `Item ${itemId} was found for MFC id ${id}, then was gone, so mfc_items.ingest has no Item to refresh`,
        );
      const { saved, selections, picture: outcome } = refreshed.value;
      scope.log.set({
        mfc: { ...mfc, outcome: saved, selections, picture: pictureLog(picture, outcome) },
      });
      return Result.ok<IngestResult>(
        saved === "refreshed"
          ? { saved, itemId, mfcItemId: id, picture: outcome, selections }
          : { saved: "existing", itemId, mfcItemId: id },
      );
    },
  ),
};
