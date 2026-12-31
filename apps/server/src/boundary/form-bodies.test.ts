import { describe, expect, test } from "bun:test";
import { initLogger } from "evlog";

initLogger({ enabled: false });
const { createApp } = await import("../app");
const { publicRoutes } = await import("./public-routes");
const { routes } = await import("../routes");

const app = await createApp({ drain: undefined, authDocs: undefined });

const UPLOADS = ["POST /api/item/:id/resync", "POST /api/mfc-items/"];

const nameOf = (route: { readonly method: string; readonly path: string }) =>
  `${route.method} ${route.path}`;
const publicNames = new Set(publicRoutes.routes.map(nameOf));
const privateWrites = routes.routes.filter(
  (route) => route.method !== "GET" && !publicNames.has(nameOf(route)),
);

function multipart() {
  const form = new FormData();
  form.set("movedIds[3]", "x");
  form.set("order.title", "y");
  return form;
}
const urlencoded = () => new URLSearchParams({ "movedIds[3]": "x", "order.title": "y" });

type SentBody = FormData | URLSearchParams | string;

function send(name: string, body: SentBody, headers: Record<string, string> = {}) {
  const [method, path = ""] = name.split(" ");
  const request = new Request(`http://localhost${path.replaceAll(/:[^/]+/g, "1")}`, {
    method,
    headers: { cookie: "better-auth.session_token=not-checked-yet", ...headers },
    body,
  });
  return app.handle(request).then((response) => ({ request, response }));
}

async function refusal(name: string, body: SentBody, headers?: Record<string, string>) {
  const { response } = await send(name, body, headers);
  return { status: response.status, body: await response.json() };
}

describe("a private route reads a form only when it takes uploads", () => {
  test("the routes that take a body were discovered", () => {
    expect(privateWrites.filter((route) => route.hooks.body).length).toBeGreaterThan(20);
  });

  test.each([
    ["multipart", multipart, UPLOADS],
    ["urlencoded", urlencoded, []],
  ] as const)("a %s form is refused unread by every other route", async (_, form, readers) => {
    const answers = await Promise.all(
      privateWrites.map(async (route) => {
        const { request, response } = await send(nameOf(route), form());
        return {
          name: nameOf(route),
          status: response.status,
          expected: route.hooks.body ? 422 : 401,
          read: request.bodyUsed,
        };
      }),
    );

    expect(
      answers
        .filter(({ read }) => read)
        .map(({ name }) => name)
        .toSorted(),
    ).toEqual([...readers]);
    expect(answers.filter(({ status, expected }) => status !== expected)).toEqual([]);
  });
});

describe.each(UPLOADS)("%s reads a form flat", (name) => {
  test("a key with brackets or dots stays one key", async () => {
    const form = new FormData();
    form.set("page[3]", "x");
    form.set("picture.name", "y");

    expect(await refusal(name, form)).toMatchObject({
      status: 422,
      body: { found: { "page[3]": "x", "picture.name": "y" } },
    });
  });

  test("a repeated key is a list, so two pages are refused", async () => {
    const form = new FormData();
    form.append("page", "first");
    form.append("page", "second");

    expect(await refusal(name, form)).toMatchObject({
      status: 422,
      body: { found: { page: ["first", "second"] } },
    });
  });

  test("a form that cannot be read answers 400", async () => {
    const { response } = await send(name, "no boundary here", {
      "content-type": "multipart/form-data; boundary=b",
    });

    expect(response.status).toBe(400);
  });

  test("JSON is still read", async () => {
    const headers = { "content-type": "application/json" };

    expect(await refusal(name, JSON.stringify({ page: "" }), headers)).toMatchObject({
      status: 422,
      body: { found: { page: "" } },
    });
  });
});
