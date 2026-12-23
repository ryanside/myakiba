import { collectionItemEditSchema } from "@myakiba/contracts/collection/fields";
import { fillItemsBodySchema } from "@myakiba/contracts/collection/fill";
import { positionOrderInputSchema } from "@myakiba/contracts/shared/position-order";
import { privateApi } from "@/boundary/private-api";
import { serve } from "@/domain/kernel";
import { todayQuerySchema } from "@/lib/reached-dates";
import { collectionQuerySchema, collectionParamSchema, collectionDeleteSchema } from "./model";
import { Collection } from "./module";

const collectionRouter = privateApi("/collection")
  .get("/", (ctx) => serve(ctx, Collection.list, ctx.query), { query: collectionQuerySchema })
  .get("/:id", (ctx) => serve(ctx, Collection.get, ctx.params), { params: collectionParamSchema })
  .put("/order", (ctx) => serve(ctx, Collection.move, ctx.body), { body: positionOrderInputSchema })
  .put("/fill", (ctx) => serve(ctx, Collection.fill, { ...ctx.body, ...ctx.query }), {
    body: fillItemsBodySchema,
    query: todayQuerySchema,
  })
  .put(
    "/:id",
    (ctx) => serve(ctx, Collection.update, { id: ctx.params.id, edit: ctx.body, ...ctx.query }),
    { body: collectionItemEditSchema, params: collectionParamSchema, query: todayQuerySchema },
  )
  .delete("/:id", (ctx) => serve(ctx, Collection.remove, ctx.params), {
    params: collectionParamSchema,
  })
  .delete("/", (ctx) => serve(ctx, Collection.removeMany, ctx.body), {
    body: collectionDeleteSchema,
  });

export default collectionRouter;
