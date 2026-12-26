import { sql } from "drizzle-orm";
import { collection } from "@myakiba/db/schema/figure";
import { itemImageSql } from "@/lib/item-image-url";

// Order thumbnails follow the Manual Order of its items. When images repeat, DISTINCT ON
// keeps the topmost item before the preview is assembled.
const orderItemImage = itemImageSql("order_item");

export const orderPreviewImagesSql = sql<string[]>`ARRAY(
  SELECT first_image.image
  FROM (
    SELECT DISTINCT ON (${orderItemImage})
      ${orderItemImage} AS image,
      order_collection.order_rank,
      order_collection.created_at,
      order_collection.id AS sort_key
    FROM "collection" order_collection
    INNER JOIN item order_item ON order_item.id = order_collection.item_id
    WHERE order_collection.order_id = "order".id
      AND ${orderItemImage} IS NOT NULL
    ORDER BY ${orderItemImage}, order_collection.order_rank DESC, order_collection.created_at DESC, order_collection.id DESC
  ) first_image
  ORDER BY first_image.order_rank DESC, first_image.created_at DESC, first_image.sort_key DESC
)`;

export const joinedImagesWithRepeatsSql = sql<
  string[]
>`COALESCE(ARRAY_AGG(${itemImageSql()} ORDER BY ${collection.orderRank} DESC, ${collection.createdAt} DESC, ${collection.id} DESC) FILTER (WHERE ${itemImageSql()} IS NOT NULL), '{}')`;

export const previewOf = (images: readonly string[]) => [...new Set(images)].slice(0, 4);
