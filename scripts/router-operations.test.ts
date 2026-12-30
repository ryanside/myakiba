import { expect, test } from "bun:test";
import { Glob } from "bun";
import { CODE_FILE, TEST_FILE } from "./code-files";
import path from "node:path";
import { parseSync, Visitor } from "oxc-parser";
import type { CallExpression, Expression, Node } from "oxc-parser";

const METHODS = new Set(["get", "post", "put", "patch", "delete", "all", "head", "options"]);

function violations(file: string, source: string, hasRoutes = false) {
  const hits: string[] = [];
  const ast = parseSync(file, source).program;
  const names = new Set<string>();
  const namespaces = new Set<string>();
  const calls: CallExpression[] = [];
  /** Each expression a function can return, with that function. */
  const returned = new Map<Expression, Node | undefined>();
  const functions: Node[] = [];
  const markReturned = (expression: Expression): void => {
    if (expression.type === "AwaitExpression") markReturned(expression.argument);
    else if (expression.type === "ConditionalExpression") {
      markReturned(expression.consequent);
      markReturned(expression.alternate);
    } else returned.set(expression, functions.at(-1));
  };
  new Visitor({
    ImportDeclaration(node) {
      for (const specifier of node.specifiers) {
        if (node.source.value === "@/domain/kernel") {
          if (specifier.type === "ImportNamespaceSpecifier") namespaces.add(specifier.local.name);
          if (
            specifier.type === "ImportSpecifier" &&
            specifier.imported.type === "Identifier" &&
            specifier.imported.name === "serve"
          )
            names.add(specifier.local.name);
        }
        if (
          node.source.value === "elysia" &&
          specifier.type === "ImportSpecifier" &&
          specifier.imported.type === "Identifier" &&
          specifier.imported.name === "ElysiaCustomStatusResponse"
        )
          hits.push(`${file} imports ElysiaCustomStatusResponse`);
      }
    },
    ReturnStatement(node) {
      if (node.argument) markReturned(node.argument);
    },
    ArrowFunctionExpression(node) {
      functions.push(node);
      if (node.body.type !== "BlockStatement") markReturned(node.body);
    },
    "ArrowFunctionExpression:exit"() {
      functions.pop();
    },
    FunctionExpression(node) {
      functions.push(node);
    },
    "FunctionExpression:exit"() {
      functions.pop();
    },
    FunctionDeclaration(node) {
      functions.push(node);
    },
    "FunctionDeclaration:exit"() {
      functions.pop();
    },
    CallExpression(node) {
      calls.push(node);
    },
  }).visit(ast);
  const isServe = (node: Node) => {
    if (node.type !== "CallExpression") return false;
    const { callee } = node;
    return (
      (callee.type === "Identifier" && names.has(callee.name)) ||
      (callee.type === "MemberExpression" &&
        callee.object.type === "Identifier" &&
        namespaces.has(callee.object.name) &&
        callee.property.type === "Identifier" &&
        callee.property.name === "serve")
    );
  };
  for (const call of calls.filter(isServe)) {
    if (!returned.has(call))
      hits.push(
        `${file}:${source.slice(0, call.start).split("\n").length} must return serve directly`,
      );
  }
  if (hasRoutes) {
    for (const call of calls) {
      const { callee } = call;
      if (
        callee.type !== "MemberExpression" ||
        callee.property.type !== "Identifier" ||
        !METHODS.has(callee.property.name)
      )
        continue;
      const handler = call.arguments[1];
      if (
        !handler ||
        (handler.type !== "ArrowFunctionExpression" && handler.type !== "FunctionExpression")
      ) {
        hits.push(`${file} ${callee.property.name} handler must define its serve call`);
        continue;
      }
      const answers = [...returned].filter(([, owner]) => owner === handler);
      if (answers.length === 0 || !answers.every(([answer]) => isServe(answer)))
        hits.push(`${file} ${callee.property.name} handler answers without serve`);
    }
  }
  return hits;
}

test("router operation check rejects status and null branching, including aliases", () => {
  for (const source of [
    `import { serve } from "@/domain/kernel"; async function route(ctx) { const saved = await serve(ctx, op, {}); if (saved !== null) return saved; }`,
    `import { serve as answer } from "@/domain/kernel"; async function route(ctx) { const saved = await answer(ctx, op, {}); return saved; }`,
    `import { ElysiaCustomStatusResponse as Status } from "elysia";`,
    `import * as kernel from "@/domain/kernel"; async function route(ctx) { const saved = await kernel.serve(ctx, op, {}); return saved; }`,
  ])
    expect(violations("fixture.ts", source).length).toBeGreaterThan(0);
});

test("router operation check accepts direct answers and rejects missing or repeated operations", () => {
  const imported = `import { serve } from "@/domain/kernel";`;
  expect(
    violations(
      "fixture.ts",
      `${imported} router.get("/status", async (ctx) => { return await serve(ctx, op, {}); });`,
      true,
    ),
  ).toEqual([]);
  expect(
    violations("fixture.ts", `${imported} router.post("/item", namedHandler);`, true),
  ).toHaveLength(1);
  expect(
    violations("fixture.ts", `${imported} router.post("/item", ctx => serve(ctx, op, {}));`, true),
  ).toEqual([]);
  expect(
    violations(
      "fixture.ts",
      `${imported} router.post("/item", ctx => { ctx.log.set({}); return serve(ctx, op, {}); });`,
      true,
    ),
  ).toEqual([]);
  expect(
    violations(
      "fixture.ts",
      `${imported} router.get("/item", ctx => ctx.query.all ? serve(ctx, all, {}) : serve(ctx, one, {}));`,
      true,
    ),
  ).toEqual([]);
  for (const handler of [
    "ctx => { return null; }",
    "({ user }) => ({ name: user.name })",
    "ctx => { if (!ctx.query.id) return ctx.user; return serve(ctx, op, {}); }",
  ])
    expect(
      violations("fixture.ts", `${imported} router.post("/item", ${handler});`, true),
    ).toHaveLength(1);
  expect(
    violations(
      "fixture.ts",
      `${imported} router.post("/item", async ctx => { await serve(ctx, op, {}); return serve(ctx, next, {}); });`,
      true,
    ).length,
  ).toBeGreaterThan(0);
});

const ROUTES = /^apps\/server\/src\/routers\/[^/]+\/index\.\w+$/u;

test("every route answers with one domain operation", async () => {
  const root = path.resolve(import.meta.dir, "..");
  const hits: string[] = [];
  let routers = 0;
  for await (const file of new Glob(`apps/server/src/routers/**/${CODE_FILE}`).scan(root)) {
    if (TEST_FILE.test(file)) continue;
    const hasRoutes = ROUTES.test(file);
    if (hasRoutes) routers += 1;
    hits.push(...violations(file, await Bun.file(path.join(root, file)).text(), hasRoutes));
  }
  expect(routers).toBeGreaterThan(10);
  if (hits.length > 0)
    throw new Error(
      `A route reads or writes through one query or command of its router's module.ts and returns serve(ctx, Module.op, input), which checks the answer's shape and reports its failures:\n${hits.join("\n")}`,
    );
});
