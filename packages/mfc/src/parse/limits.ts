import { isTag } from "domhandler";
import type { ChildNode } from "domhandler";
import { DomHandler, Parser } from "htmlparser2";

export const PAGE_LIMITS = {
  depth: 64,
  children: 1024,
  nodes: 10_000,
  fieldDepth: 32,
  dataFields: 300,
  entries: 1000,
  releases: 200,
  titleLength: 2000,
  entryNameLength: 500,
  valueLength: 2000,
  warnings: 100,
} as const;

export type PageLimit = keyof typeof PAGE_LIMITS;

export type TooLarge = { readonly limit: PageLimit; readonly measured: number };

export function firstPast(sizes: readonly (readonly [PageLimit, number])[]): TooLarge | null {
  const past = sizes.find(([limit, measured]) => measured > PAGE_LIMITS[limit]);
  return past ? { limit: past[0], measured: past[1] } : null;
}

class BoundedTree extends DomHandler {
  readonly #elementChildren = [0];
  #nodes = 0;
  exceeded: TooLarge | null = null;
  pausable: Parser | null = null;

  override onopentag(name: string, attribs: Record<string, string>): void {
    super.onopentag(name, attribs);
    this.#elementChildren.push(0);
    const depth = this.#elementChildren.length - 1;
    if (depth > PAGE_LIMITS.depth) this.#stop("depth", depth);
  }

  override onclosetag(): void {
    super.onclosetag();
    this.#elementChildren.pop();
  }

  protected override addNode(node: ChildNode): void {
    super.addNode(node);
    this.#nodes += 1;
    if (this.#nodes > PAGE_LIMITS.nodes) this.#stop("nodes", this.#nodes);
    if (!isTag(node)) return;
    const parent = this.#elementChildren.length - 1;
    const children = (this.#elementChildren[parent] ?? 0) + 1;
    this.#elementChildren[parent] = children;
    if (children > PAGE_LIMITS.children) this.#stop("children", children);
  }

  #stop(limit: PageLimit, measured: number): void {
    this.exceeded ??= { limit, measured };
    this.pausable?.pause();
  }
}

export function parseBoundedDocument(
  html: string,
): { readonly root: DomHandler["root"] } | { readonly exceeded: TooLarge } {
  const tree = new BoundedTree();
  const parser = new Parser(tree);
  tree.pausable = parser;
  parser.end(html);
  return tree.exceeded ? { exceeded: tree.exceeded } : { root: tree.root };
}

const CLIPPED_LENGTH = 100;

export function clippedQuote(value: string): string {
  return `"${value.length > CLIPPED_LENGTH ? `${value.slice(0, CLIPPED_LENGTH)}…` : value}"`;
}
