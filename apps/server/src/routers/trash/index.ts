import { purgeBodySchema, restoreBodySchema } from "@myakiba/contracts/trash/schema";
import { privateApi } from "@/boundary/private-api";
import { serve } from "@/domain/kernel";
import { trashPageQuerySchema } from "./model";
import { Trash } from "./module";

const trashRouter = privateApi("/trash")
  .get("/", (ctx) => serve(ctx, Trash.list, ctx.query), { query: trashPageQuerySchema })
  .post("/restore", (ctx) => serve(ctx, Trash.restore, ctx.body), { body: restoreBodySchema })
  .delete("/", (ctx) => serve(ctx, Trash.purge, ctx.body), { body: purgeBodySchema });

export default trashRouter;
