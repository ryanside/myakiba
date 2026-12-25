import * as z from "zod";

export const itemParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const itemIdParamSchema = z.object({
  id: z.string().trim().min(1),
});

export type EntriesWithRoles = {
  id: string;
  category: string;
  name: string;
  role: string | null;
  roles: string[];
  sourceLabel: string | null;
  materialPercentage: number | null;
  inCollection: boolean;
};
