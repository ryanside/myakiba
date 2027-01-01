import { Failure } from "@/domain/failure";

export class ItemDatabaseFull extends Failure(
  "ItemDatabaseFull",
  "conflict",
  "Item Database full. Limit is 20,000 Items.",
) {}
