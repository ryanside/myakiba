import { fillItemsBodySchema } from "@myakiba/contracts/collection/fill";
import { privateApi } from "@/boundary/private-api";
import { serve } from "@/domain/kernel";
import { todayQuerySchema } from "@/lib/reached-dates";
import {
  collectionQuerySchema,
  collectionParamSchema,
  collectionUpdateSchema,
  collectionDeleteSchema,
} from "./model";
import { Collection } from "./module";

const collectionRouter = privateApi("/collection")
  .get("/", (ctx) => serve(ctx, Collection.list, ctx.query), { query: collectionQuerySchema })
  .get("/:id", (ctx) => serve(ctx, Collection.get, ctx.params), { params: collectionParamSchema })
  .put("/fill", (ctx) => serve(ctx, Collection.fill, { ...ctx.body, ...ctx.query }), {
    body: fillItemsBodySchema,
    query: todayQuerySchema,
  })
  .put(
    "/:id",
    (ctx) => serve(ctx, Collection.update, { id: ctx.params.id, update: ctx.body, ...ctx.query }),
    { body: collectionUpdateSchema, params: collectionParamSchema, query: todayQuerySchema },
  )
  .delete("/:id", (ctx) => serve(ctx, Collection.remove, ctx.params), {
    params: collectionParamSchema,
  })
  .delete("/", (ctx) => serve(ctx, Collection.removeMany, ctx.body), {
    body: collectionDeleteSchema,
  });

export default collectionRouter;
