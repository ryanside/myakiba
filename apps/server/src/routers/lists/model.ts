import * as z from "zod";
import {
  LIST_PAGE_SIZE,
  listIdsSchema,
  listTargetsSchema,
  MAX_LIST_MEMBERS_PER_ADD,
} from "@myakiba/contracts/lists/schema";
import {
  paginationLimitSchema,
  paginationOffsetSchema,
} from "@myakiba/contracts/shared/pagination";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";

export const listIdParamSchema = z.object({
  listId: z.string().trim().min(1).max(WRITE_LIMITS.id),
});

export const listPageQuerySchema = z.object({
  limit: paginationLimitSchema.optional().default(LIST_PAGE_SIZE),
  offset: paginationOffsetSchema.optional().default(0),
});

export const listOptionsForTargetsSchema = z.object({ targets: listTargetsSchema });

export const addTargetsToListsSchema = z
  .object({ targets: listTargetsSchema, listIds: listIdsSchema })
  .refine(({ targets, listIds }) => targets.length * listIds.length <= MAX_LIST_MEMBERS_PER_ADD, {
    error: `One add makes at most ${MAX_LIST_MEMBERS_PER_ADD} List Members`,
  });

export const removeTargetsFromListSchema = listIdParamSchema.extend({
  targets: listTargetsSchema,
});

export const removeListMembersSchema = z.object({
  memberIds: z
    .array(z.string().trim().min(1).max(WRITE_LIMITS.id))
    .min(1)
    .max(WRITE_LIMITS.ids)
    .refine((memberIds) => new Set(memberIds).size === memberIds.length, {
      error: "Selected IDs must be unique",
    }),
});

export const deleteListsSchema = z.object({ listIds: listIdsSchema });
