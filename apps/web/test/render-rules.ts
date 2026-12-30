/**
 * Rules for everything a web test renders, whatever the test is about. React reports each commit to
 * the devtools hook, so this also sees markup that one commit shows and the next takes away.
 */
import type { FunctionComponent, HTMLProps } from "react";

type Linked = {
  readonly key: string | null;
  readonly index: number;
  readonly child: Fiber | null;
  readonly sibling: Fiber | null;
  readonly alternate: Fiber | null;
  readonly deletions: readonly Fiber[] | null;
  readonly _debugOwner?:
    | (Fiber & { readonly memoizedProps?: HTMLProps<HTMLElement> | null })
    | null;
};
type ElementFiber = Linked & {
  readonly tag: 5;
  readonly type: string;
  readonly stateNode: Element;
  readonly memoizedProps: Pick<
    HTMLProps<HTMLElement>,
    "href" | "role" | "style" | "tabIndex" | "type"
  >;
};
type Fiber =
  | ElementFiber
  | (Linked & { readonly tag: 0 | 1 | 15; readonly type: FunctionComponent })
  | (Linked & { readonly tag: 11; readonly type: { readonly render: FunctionComponent } })
  | (Linked & { readonly tag: 3 | 4; readonly type: null });

const ELEMENT = 5;
const PORTAL = 4;

const CONTROL_ROLES: ReadonlySet<string | undefined> = new Set([
  "button",
  "checkbox",
  "link",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "option",
  "radio",
  "switch",
  "tab",
]);
const FIELDS: ReadonlySet<string> = new Set(["button", "select", "textarea", "summary"]);

const broken = new Set<string>();

function componentOf(fiber: Fiber): FunctionComponent | undefined {
  switch (fiber.tag) {
    case 0:
    case 1:
    case 15:
      return fiber.type;
    case 11:
      return fiber.type.render;
    default:
      return undefined;
  }
}

function nameOf(fiber: Fiber): string {
  const own = fiber.tag === ELEMENT ? `<${fiber.type}>` : componentOf(fiber)?.name || "A component";
  const owner = fiber._debugOwner && componentOf(fiber._debugOwner)?.name;
  return owner ? `${own} in ${owner}` : own;
}

const isLink = ({ type, memoizedProps: { href } }: ElementFiber) =>
  type === "a" && href !== undefined;

const isControl = (fiber: ElementFiber) =>
  fiber.type === "button" || isLink(fiber) || CONTROL_ROLES.has(fiber.memoizedProps.role);

function takesFocus(fiber: ElementFiber): boolean {
  const { type, memoizedProps: props } = fiber;
  if (type === "input") return props.type !== "hidden";
  return FIELDS.has(type) || isLink(fiber) || (props.tabIndex ?? -1) >= 0;
}

/** A test's stand-in for the router's Link that was given a name and dropped it. The real one keeps it. */
function isNamelessStandIn({ _debugOwner: owner }: ElementFiber): boolean {
  if (!owner || componentOf(owner)?.name !== "Link") return false;
  return owner.memoizedProps?.["aria-label"] !== undefined;
}

const isNamed = (element: Element) =>
  ["aria-label", "aria-labelledby", "title", "alt"].some((name) =>
    element.getAttribute(name)?.trim(),
  );

function isUnnamed({ stateNode: element }: ElementFiber): boolean {
  return (
    element.matches("button, a[href]") &&
    !element.textContent.trim() &&
    !isNamed(element) &&
    !element.closest("[aria-hidden=true]") &&
    ![...element.querySelectorAll("[aria-label], img[alt]")].some(isNamed) &&
    !(element instanceof HTMLButtonElement && element.labels.length > 0)
  );
}

const SIZE =
  /^(?:(?:min|max)?(?:width|height|inlineSize|blockSize)|padding\w*|border\w*Width|gap|rowGap|columnGap|flexBasis|flexGrow|flexShrink|fontSize)$/iu;

/** A size a browser drops with its whole declaration, so the element falls back to its own size. */
function droppedSize({ memoizedProps: { style } }: ElementFiber): string | undefined {
  const [name, value] =
    Object.entries(style ?? {}).find(
      ([property, given]) =>
        given !== undefined &&
        SIZE.test(property) &&
        (Number.parseFloat(String(given)) < 0 || /NaN|undefined|Infinity/u.test(String(given))),
    ) ?? [];
  return name && `${name}: ${String(value)}`;
}

/** Two functions from one place in the source: the later one was made by running that place again. */
function isBuiltAgain(before: Fiber, after: Fiber): boolean {
  if (after.alternate !== null || before.key !== after.key) return false;
  if (before.key === null && before.index !== after.index) return false;
  const [old, now] = [componentOf(before), componentOf(after)];
  return old !== undefined && now !== undefined && old !== now && String(old) === String(now);
}

function checkChildren(parent: Fiber) {
  for (const before of parent.deletions ?? []) {
    for (let after = parent.child; after; after = after.sibling) {
      if (!isBuiltAgain(before, after)) continue;
      const source = String(componentOf(after)).slice(0, 300);
      broken.add(
        `${nameOf(after)} was on screen and its function was built again, so React threw away its elements, with what was typed, open or focused in them. Table columns and components made inside a component do this. Build them once, and read what changes, such as what is saving, from a context.\n${source}`,
      );
    }
  }
}

function checkElement(fiber: ElementFiber, outer: ElementFiber | undefined) {
  const size = droppedSize(fiber);
  if (size)
    broken.add(
      `${nameOf(fiber)} has the size \`${size}\`, which a browser ignores. A difference of two measured heights can come out just below zero, so floor it with Math.max(0, …).`,
    );
  if (outer && takesFocus(fiber))
    broken.add(
      `${nameOf(fiber)} is inside ${nameOf(outer)}. That is two Tab stops for one control, and a screen reader leaves the inner one out. Keep one control and style it, for example \`<Button render={<Link … />}>\`, or make the outer one a group.`,
    );
  if (isUnnamed(fiber) && !isNamelessStandIn(fiber))
    broken.add(
      `${nameOf(fiber)} has no text, so a screen reader cannot say what it does. Give it an aria-label.`,
    );
}

function checkCommit(root: Fiber) {
  const waiting: [fiber: Fiber, outer: ElementFiber | undefined][] = [[root, undefined]];
  for (let next = waiting.pop(); next; next = waiting.pop()) {
    const [fiber, outer] = next;
    if (fiber.tag === ELEMENT) checkElement(fiber, outer);
    checkChildren(fiber);
    // React keeps the same child when nothing below this fiber rendered again.
    if (fiber.alternate && fiber.alternate.child === fiber.child) continue;
    const around = fiber.tag === ELEMENT && isControl(fiber) ? fiber : outer;
    for (let child = fiber.child; child; child = child.sibling)
      waiting.push([child, fiber.tag === PORTAL ? undefined : around]);
  }
}

Object.assign(globalThis, {
  __REACT_DEVTOOLS_GLOBAL_HOOK__: {
    supportsFiber: true,
    inject: () => 1,
    onCommitFiberRoot: (_renderer: number, { current }: { readonly current: Fiber }) =>
      checkCommit(current),
    onCommitFiberUnmount() {},
  },
});

// What React says about how a test is written, an error a test caused, an element happy-dom lacks,
// and a list library that asks for a render while React is in one, which React then does next.
const NOT_OURS =
  /act\(|error occurred in the|is unrecognized in this browser|flushSync was called from inside/u;
const { error } = console;
console.error = (...values: Parameters<typeof error>) => {
  const [format, ...rest] = values;
  const caller = new Error("called from").stack?.split("\n")[2] ?? "";
  if (/\/react(?:-dom)?\/cjs\//u.test(caller)) {
    const said = String(format)
      .replaceAll(/%[so]/gu, () => String(rest.shift()))
      .trim();
    if (!NOT_OURS.test(said)) broken.add(said);
  }
  error(...values);
};

export function takeBrokenRules(): readonly string[] {
  const found = [...broken];
  broken.clear();
  return found;
}
