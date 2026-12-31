import * as z from "zod";
import { fillOrdersBodySchema } from "@myakiba/contracts/orders/fill";
import {
  cascadeOptionsSchema,
  newOrderSchema,
  orderEditSchema,
  boardMoveSchema,
  orderItemIdsQuerySchema,
  orderItemsQuerySchema,
} from "@myakiba/contracts/orders/schema";
import { positionOrderInputSchema } from "@myakiba/contracts/shared/position-order";
import { idListSchema, WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import { privateApi } from "@/boundary/private-api";
import { serve } from "@/domain/kernel";
import { rowIdsQuerySchema } from "@/lib/ordered-list";
import { rateLimit } from "@/middleware/rate-limit";
import { todayQuerySchema } from "@/lib/reached-dates";
import {
  mergeDraftBodySchema,
  newOrderDraftBodySchema,
  ordersQuerySchema,
  orderIdParamSchema,
} from "./model";
import { Orders } from "./module";

const ordersRouter = privateApi("/orders")
  .use(rateLimit)
  .get("/ids", (ctx) => serve(ctx, Orders.ids, ctx.query), { query: ordersQuerySchema })
  .get("/rows", (ctx) => serve(ctx, Orders.rows, ctx.query), { query: rowIdsQuerySchema })
  .post("/merge-draft", (ctx) => serve(ctx, Orders.mergeDraft, ctx.body), {
    body: mergeDraftBodySchema,
  })
  .post("/new-order-draft", (ctx) => serve(ctx, Orders.newOrderDraft, ctx.body), {
    body: newOrderDraftBodySchema,
  })
  .get("/:orderId", (ctx) => serve(ctx, Orders.get, ctx.params), { params: orderIdParamSchema })
  .get("/:orderId/items", (ctx) => serve(ctx, Orders.items, { ...ctx.params, ...ctx.query }), {
    params: orderIdParamSchema,
    query: orderItemsQuerySchema,
  })
  .get(
    "/:orderId/items/ids",
    (ctx) => serve(ctx, Orders.itemIds, { ...ctx.params, ...ctx.query }),
    {
      params: orderIdParamSchema,
      query: orderItemIdsQuerySchema,
    },
  )
  .get(
    "/:orderId/items/rows",
    (ctx) => serve(ctx, Orders.itemRows, { ...ctx.params, ...ctx.query }),
    { params: orderIdParamSchema, query: rowIdsQuerySchema },
  )
  .get("/:orderId/item-releases", (ctx) => serve(ctx, Orders.itemReleases, ctx.params), {
    params: orderIdParamSchema,
  })
  .post("/merge", (ctx) => serve(ctx, Orders.merge, ctx.body), {
    body: z.object({
      orderIds: idListSchema,
      newOrder: newOrderSchema,
    }),
  })
  .post("/split", (ctx) => serve(ctx, Orders.split, ctx.body), {
    body: z.object({
      commitId: z.uuid().optional(),
      collectionIds: idListSchema,
      newOrder: newOrderSchema,
    }),
    rateLimit: "orderSplit",
  })
  .put("/move-items", (ctx) => serve(ctx, Orders.moveItems, ctx.body), {
    body: z.object({
      targetOrderId: z.string().max(WRITE_LIMITS.id),
      collectionIds: idListSchema,
      orderIds: idListSchema.optional(),
    }),
  })
  .put(
    "/:orderId/board-move",
    (ctx) => serve(ctx, Orders.moveOnBoard, { ...ctx.params, ...ctx.query, ...ctx.body }),
    { params: orderIdParamSchema, query: todayQuerySchema, body: boardMoveSchema },
  )
  .put("/order", (ctx) => serve(ctx, Orders.move, ctx.body), { body: positionOrderInputSchema })
  .put(
    "/:orderId/items/order",
    (ctx) => serve(ctx, Orders.moveOrderItems, { ...ctx.params, ...ctx.body }),
    { params: orderIdParamSchema, body: positionOrderInputSchema },
  )
  .put("/fill", (ctx) => serve(ctx, Orders.fill, { ...ctx.body, ...ctx.query }), {
    body: fillOrdersBodySchema,
    query: todayQuerySchema,
  })
  .put(
    "/:orderId",
    (ctx) => serve(ctx, Orders.update, { ...ctx.params, ...ctx.body, ...ctx.query }),
    {
      params: orderIdParamSchema,
      query: todayQuerySchema,
      body: z.strictObject({
        order: orderEditSchema,
        cascadeOptions: cascadeOptionsSchema,
      }),
    },
  )
  .delete("/", (ctx) => serve(ctx, Orders.remove, ctx.body), {
    body: z.object({ orderIds: idListSchema }),
  })
  .delete("/items", (ctx) => serve(ctx, Orders.removeItems, ctx.body), {
    body: z.object({ collectionIds: idListSchema }),
  })
  .delete("/:orderId/items/:collectionId", (ctx) => serve(ctx, Orders.removeItem, ctx.params), {
    params: z.object({ orderId: z.string(), collectionId: z.string() }),
  });

export default ordersRouter;
