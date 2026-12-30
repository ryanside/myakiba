import { describe, expect, mock, test } from "bun:test";
import path from "node:path";
import { eq } from "drizzle-orm";
import type { PutObjectCommand } from "@aws-sdk/client-s3";
import { collection, item, wishlistItem } from "@myakiba/db/schema/figure";
import { ALICE, RELEASE, newOrder, trashApp } from "../../test/trash";
import { MEETINGS, comparable, everyRow } from "../../test/twice";

const bucket = new Map<string, number>();
const realS3 = await import("@aws-sdk/client-s3");
await mock.module("@aws-sdk/client-s3", () => ({
  ...realS3,
  S3Client: class {
    async send({ input }: PutObjectCommand) {
      bucket.set(input.Key ?? "", (input.Body as Uint8Array).byteLength);
      return { $metadata: { httpStatusCode: 200 } };
    }
  },
}));

const { db, send, remove, seed, inTrash } = await trashApp();
const { routes } = await import("../routes");

const MFC_ID = 98_777;
const page = await Bun.file(
  path.join(import.meta.dir, "../../../../packages/mfc/fixtures/item-98777.html"),
).text();
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

function upload(mfcItemId?: number) {
  const form = new FormData();
  if (mfcItemId !== undefined) form.set("mfcItemId", String(mfcItemId));
  form.set("page", new File([page], "page.html", { type: "text/html" }));
  form.set("picture", new File([JPEG], "picture.jpg", { type: "image/jpeg" }));
  return form;
}

type Body = Exclude<Parameters<typeof send>[2], undefined>;
type Sent = { readonly to?: string; readonly body?: Body };
type Write = {
  readonly sent: () => Sent | Promise<Sent>;
  /** The repeat's answer, when the first send already deleted, moved or restored its records. */
  readonly repeatStatus?: 404;
  readonly sameAnswer?: true;
};

const today = "?today=2026-06-15";
const place = (movedIds: string[], anchorId: string | null = null) => ({
  body: { movedIds, anchorId, placement: "before" },
});
const once = (body: Body) => () => ({ body: { ...body, commitId: crypto.randomUUID() } });
const deletedOrder = () => remove("/orders", { orderIds: ["order-1"] });

function add(ownership: Body, listIds: string[] = []) {
  const body = {
    commitId: crypto.randomUUID(),
    wishlist: true,
    rows: [
      { itemId: "item-1", price: 100 },
      { itemId: "item-4", price: null },
    ],
    ownership: ownership as never,
    listIds,
  };
  return { body };
}

type Writes = { readonly [route: string]: { readonly [name: string]: Write } };

const WRITES = {
  "POST /api/add/commit": {
    "into the Collection": {
      sent: () =>
        add(
          {
            kind: "collection",
            shared: {
              shop: "",
              collectionDate: null,
              shippingMethod: "n/a",
              condition: "New",
              count: 1,
            },
          },
          ["list-1"],
        ),
    },
    "into a new Order": {
      sent: () => add({ kind: "order", order: { kind: "new", fields: newOrder } }),
    },
    "into an existing Order": {
      sent: () => add({ kind: "order", order: { kind: "existing", orderId: "order-2" } }),
    },
  },
  "PUT /api/collection/order": { "": { sent: () => place(["c-loose"], "c-owned") } },
  "PUT /api/collection/fill": {
    "to a status": {
      sent: () => ({
        to: `/collection/fill${today}`,
        body: { ids: ["c-shipped", "c-ordered"], fill: { field: "status", value: "Owned" } },
      }),
    },
    "of tags": {
      sent: () => ({
        to: `/collection/fill${today}`,
        body: { ids: ["c-loose"], fill: { field: "tags", value: ["gift"] } },
      }),
    },
  },
  "PUT /api/collection/:id": {
    "": {
      sent: () => ({
        to: `/collection/c-ordered${today}`,
        body: { status: "Owned", count: 3, releaseId: RELEASE },
      }),
    },
    "with a blank date beside its status": {
      sent: () => ({
        to: `/collection/c-ordered${today}`,
        body: { status: "Owned", collectionDate: null },
      }),
    },
  },
  "DELETE /api/collection": {
    "": { sent: () => ({ body: { ids: ["c-owned", "c-loose"] } }), repeatStatus: 404 },
  },
  "POST /api/item/:id/resync": {
    "": {
      sent: async () => {
        await db.update(item).set({ externalId: MFC_ID }).where(eq(item.id, "item-1"));
        return { to: `/item/${MFC_ID}/resync`, body: upload() };
      },
    },
  },
  "POST /api/lists": {
    "": { sent: once({ title: "Wants", description: "" }), sameAnswer: true },
  },
  "PATCH /api/lists/order": { "": { sent: () => place(["list-1"], "list-2") } },
  "POST /api/lists/targets/options": {
    "": { sent: () => ({ body: { targets: [{ type: "order", id: "order-2" }] } }) },
  },
  "PUT /api/lists/targets": {
    "": {
      sent: () => ({
        body: {
          listIds: ["list-2", "list-1"],
          targets: [
            { type: "item", id: "item-4" },
            { type: "collectionItem", id: "c-2" },
            { type: "order", id: "order-2" },
          ],
        },
      }),
    },
  },
  "DELETE /api/lists/targets": {
    "": {
      sent: () => ({ body: { listId: "list-1", targets: [{ type: "order", id: "order-1" }] } }),
    },
  },
  "PUT /api/lists/:listId": {
    "": { sent: () => ({ to: "/lists/list-1", body: { title: "Renamed", description: "" } }) },
  },
  "DELETE /api/lists": {
    "": { sent: () => ({ body: { listIds: ["list-2", "list-1"] } }), repeatStatus: 404 },
  },
  "DELETE /api/lists/:listId/members": {
    "": {
      sent: () => ({ to: "/lists/list-1/members", body: { memberIds: ["m-item", "m-order"] } }),
      repeatStatus: 404,
    },
  },
  "PATCH /api/lists/:listId/members/order": {
    "": { sent: () => ({ to: "/lists/list-1/members/order", ...place(["m-loose"], "m-item") }) },
  },
  "POST /api/mfc-items": {
    "of a new Item": { sent: () => ({ body: upload(MFC_ID) }) },
    "of a saved Item": {
      sent: async () => {
        await db.update(item).set({ externalId: MFC_ID }).where(eq(item.id, "item-1"));
        return { body: upload(MFC_ID) };
      },
    },
  },
  "POST /api/orders/merge-draft": {
    "": { sent: () => ({ body: { orderIds: ["order-1", "order-2"] } }) },
  },
  "POST /api/orders/new-order-draft": {
    "": { sent: () => ({ body: { collectionIds: ["c-2"] } }) },
  },
  "POST /api/orders/merge": {
    "": {
      sent: () => ({ body: { orderIds: ["order-2", "order-1"], newOrder } }),
      repeatStatus: 404,
    },
  },
  "POST /api/orders/split": {
    "of Order Items": {
      sent: once({ collectionIds: ["c-ordered", "c-2"], newOrder }),
      sameAnswer: true,
    },
    "of a loose Collection Item": {
      sent: once({ collectionIds: ["c-loose"], newOrder }),
      sameAnswer: true,
    },
  },
  "PUT /api/orders/move-items": {
    "": { sent: () => ({ body: { targetOrderId: "order-2", collectionIds: ["c-owned"] } }) },
    "from a named Order": {
      sent: () => ({
        body: { targetOrderId: "order-2", collectionIds: ["c-owned"], orderIds: ["order-1"] },
      }),
    },
  },
  "PUT /api/orders/:orderId/board-move": {
    "": {
      sent: () => ({
        to: `/orders/order-2/board-move${today}`,
        body: { status: "Shipped", anchorId: "order-1", placement: "before" },
      }),
    },
  },
  "PUT /api/orders/order": { "": { sent: () => place(["order-1"], "order-2") } },
  "PUT /api/orders/:orderId/items/order": {
    "": { sent: () => ({ to: "/orders/order-1/items/order", ...place(["c-owned"], "c-shipped") }) },
  },
  "PUT /api/orders/fill": {
    "to a status": {
      sent: () => ({
        to: `/orders/fill${today}`,
        body: { orderIds: ["order-2", "order-1"], fill: { field: "status", value: "Owned" } },
      }),
    },
    "to Paid": {
      sent: () => ({
        to: `/orders/fill${today}`,
        body: { orderIds: ["order-2"], fill: { field: "paid", value: true } },
      }),
    },
  },
  "PUT /api/orders/:orderId": {
    "": {
      sent: () => ({
        to: `/orders/order-2${today}`,
        body: {
          order: { status: "Shipped", shop: "Mandarake", paid: true },
          cascadeOptions: ["status", "shop"],
        },
      }),
    },
    "with blank dates beside their status and Paid": {
      sent: () => ({
        to: `/orders/order-2${today}`,
        body: {
          order: { status: "Shipped", shippingDate: null, paid: true, paymentDate: null },
          cascadeOptions: ["status", "shippingDate"],
        },
      }),
    },
    "with a blank payment date beside Paid, for an Order Item paid today": {
      sent: async () => {
        await db
          .update(collection)
          .set({ paymentDate: "2026-06-15" })
          .where(eq(collection.id, "c-2"));
        return {
          to: `/orders/order-2${today}`,
          body: { order: { paid: true, paymentDate: null }, cascadeOptions: ["paymentDate"] },
        };
      },
    },
  },
  "DELETE /api/orders": {
    "": { sent: () => ({ body: { orderIds: ["order-2", "order-1"] } }), repeatStatus: 404 },
  },
  "DELETE /api/orders/items": {
    "": { sent: () => ({ body: { collectionIds: ["c-owned", "c-2"] } }), repeatStatus: 404 },
  },
  "DELETE /api/orders/:orderId/items/:collectionId": {
    "": { sent: () => ({ to: "/orders/order-1/items/c-ordered" }), repeatStatus: 404 },
  },
  "POST /api/vocabulary/shops/rename": {
    "": { sent: () => ({ body: { from: ["AmiAmi"], to: "HLJ" } }) },
  },
  "POST /api/trash/restore": {
    "by Undo": {
      sent: async () => {
        const { batchId } = await deletedOrder();
        return { body: { batchId } };
      },
      repeatStatus: 404,
    },
    "from the Trash page": {
      sent: async () => {
        await deletedOrder();
        return { body: { ids: [await inTrash("AmiAmi preorder")] } };
      },
      repeatStatus: 404,
    },
  },
  "DELETE /api/trash": {
    "of one record": {
      sent: async () => {
        await deletedOrder();
        return { body: { ids: [await inTrash("AmiAmi preorder")] } };
      },
      repeatStatus: 404,
    },
    "of everything": {
      sent: async () => {
        await deletedOrder();
        return { body: { all: true } };
      },
    },
  },
  "PATCH /api/wishlist/order": { "": { sent: () => place(["w-3"], "w-2") } },
  "PUT /api/wishlist/:itemId": { "": { sent: () => ({ to: "/wishlist/item-1" }) } },
  "DELETE /api/wishlist/:itemId": { "": { sent: () => ({ to: "/wishlist/item-2" }) } },
} satisfies Writes;

const nameOf = ({ method, path: route }: { readonly method: string; readonly path: string }) =>
  `${method} ${route.replace(/(?<=.)\/$/u, "")}`;
const writeRoutes = routes.routes
  .filter(({ method, path: route }) => method !== "GET" && !route.startsWith("/api/auth/"))
  .map(nameOf);

const cases = Object.entries<Writes[string]>(WRITES).flatMap(([route, writes]) =>
  Object.entries<Write>(writes).map(
    ([name, write]) => [`${route} ${name}`.trim(), route, write] as const,
  ),
);

async function start(route: string, write: Write) {
  await seed();
  bucket.clear();
  await db.insert(wishlistItem).values([
    { id: "w-2", userId: ALICE, itemId: "item-2", position: 0 },
    { id: "w-3", userId: ALICE, itemId: "item-3", position: 1 },
  ]);
  const { to, body } = await write.sent();
  const [method = "", pattern = ""] = route.split(" ");
  const before = await everyRow();
  return {
    request: () => send(method, to ?? pattern.replace(/^\/api/u, ""), body),
    result: async () => ({
      rows: comparable(await everyRow(), before),
      bucket: [...bucket],
    }),
  };
}

test("every write route of the API is sent twice below", () => {
  expect(writeRoutes.length).toBeGreaterThan(25);
  expect(Object.keys(WRITES).toSorted()).toEqual(writeRoutes.toSorted());
});

describe("two of the same write at once leave what one leaves", () => {
  test.each(cases)(
    "%s",
    async (_, route, write) => {
      const single = await start(route, write);
      const { status } = await single.request();
      expect(status).toBe(200);
      const one = await single.result();

      for (const [how, meet] of MEETINGS) {
        const twice = await start(route, write);
        const answers = await meet(twice.request, twice.request);
        expect({ how, ...(await twice.result()) }).toEqual({ how, ...one });
        expect({ how, statuses: answers.map((answer) => answer.status).toSorted() }).toEqual({
          how,
          statuses: [200, write.repeatStatus ?? 200],
        });
        if (write.sameAnswer)
          expect({ how, body: answers[1].body }).toEqual({ how, body: answers[0].body });
      }
    },
    60_000,
  );
});
