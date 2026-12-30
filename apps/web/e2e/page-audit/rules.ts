/** Runs inside the page: each rule returns one line per place that breaks it. */

const px = (value: string) => Number.parseFloat(value) || 0;
const round = (value: number) => Math.round(value * 10) / 10;

const isDrawn = (element: Element): boolean =>
  element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
  !element.closest(".sr-only:not(:focus)");

function nameOf(element: Element): string {
  const { slot = element.getAttribute("class")?.split(" ")[0] } =
    element instanceof HTMLElement ? element.dataset : {};
  const label = element.getAttribute("aria-label") ?? element.textContent?.trim() ?? "";
  const tag = element.tagName.toLowerCase();
  return `${tag}${slot ? `[${slot}]` : ""}${label ? ` "${label.slice(0, 40)}"` : ""}`;
}

const drawnIn = (root: ParentNode): Element[] =>
  [...root.querySelectorAll("*")].filter((element) => {
    const { width, height } = element.getBoundingClientRect();
    return width > 1 && height > 1 && isDrawn(element);
  });

function* ancestorsOf(element: Element): Generator<Element> {
  for (let box = element.parentElement; box; box = box.parentElement) yield box;
}

// --- Colour

type Colour = { readonly rgb: readonly [number, number, number]; readonly alpha: number };
const canvas = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
const colours = new Map<string, Colour>();

function paint(css: string): readonly [number, number, number, number] {
  if (!canvas) throw new Error("No canvas to read colours with");
  canvas.clearRect(0, 0, 1, 1);
  canvas.fillStyle = "#000";
  canvas.fillStyle = css;
  canvas.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = canvas.getImageData(0, 0, 1, 1).data;
  return [r, g, b, a];
}

function colourOf(css: string): Colour {
  const known = colours.get(css);
  if (known) return known;
  const alpha = paint(css)[3] / 255;
  // A faint colour keeps too few steps per channel to read its hue, so it is read solid.
  const [r, g, b] = alpha === 0 ? [0, 0, 0] : paint(`rgb(from ${css} r g b / 1)`);
  const colour: Colour = { rgb: [r, g, b], alpha };
  colours.set(css, colour);
  return colour;
}

const over = (top: Colour, below: Colour): Colour => ({
  rgb: [0, 1, 2].map(
    (index) => (top.rgb[index] ?? 0) * top.alpha + (below.rgb[index] ?? 0) * (1 - top.alpha),
  ) as [number, number, number],
  alpha: 1,
});

const linear = (channel: number) => {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
};
const luminance = ({ rgb: [r, g, b] }: Colour) =>
  0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
function contrast(a: Colour, b: Colour): number {
  const [light = 0, dark = 0] = [luminance(a), luminance(b)].toSorted((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

function hueOf({ rgb }: Colour) {
  const [r, g, b] = [linear(rgb[0]), linear(rgb[1]), linear(rgb[2])] as const;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const x = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const y = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { chroma: Math.hypot(x, y), hue: (Math.atan2(y, x) * 180) / Math.PI };
}

/** The colours of a gradient that fills its whole box, or null for any other picture. */
function gradientIn({ backgroundImage, backgroundSize, backgroundClip }: CSSStyleDeclaration) {
  const isWhole = backgroundSize === "auto" && !backgroundClip.includes("text");
  if (
    !isWhole ||
    !/^(?:linear|radial|conic)-gradient\((?:[^()]|\([^()]*\))*\)$/u.test(backgroundImage)
  )
    return null;
  return (backgroundImage.match(/\b(?:rgba?|color|(?:ok)?l(?:ab|ch))\([^()]*\)/gu) ?? []).map(
    colourOf,
  );
}

/** What can be behind an element's text: one colour, or each of a gradient's. Empty when only a picture or a moving layer could tell. */
function backgroundsOf(element: Element): readonly Colour[] {
  let layered: readonly (readonly Colour[])[] = [[]];
  const add = (options: readonly Colour[]) => {
    layered = layered.flatMap((layers) => options.map((option) => [...layers, option]));
  };
  for (const box of [element, ...ancestorsOf(element)]) {
    const style = getComputedStyle(box);
    const colour = colourOf(style.backgroundColor);
    let isSolid = colour.alpha > 0.99;
    if (style.backgroundImage !== "none") {
      const gradient = gradientIn(style);
      if (!gradient || gradient.length === 0) return [];
      add(gradient);
      isSolid ||= gradient.every(({ alpha }) => alpha > 0.99);
    }
    add([colour]);
    if (isSolid)
      return layered.map((layers) =>
        layers.toReversed().reduce((below, layer) => over(layer, below)),
      );
    if (style.position === "absolute" || style.position === "fixed") return [];
  }
  return [];
}

const opacityOf = (element: Element) =>
  [element, ...ancestorsOf(element)].reduce(
    (opacity, box) => opacity * Number(getComputedStyle(box).opacity),
    1,
  );

function textIn(root: Element): { readonly text: string; readonly element: Element }[] {
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const found: { text: string; element: Element }[] = [];
  while (texts.nextNode()) {
    const text = texts.currentNode.textContent?.trim();
    const element = texts.currentNode.parentElement;
    if (!text || !element || element.closest("script, style, noscript, svg")) continue;
    if (isDrawn(element) && element.getBoundingClientRect().width > 1)
      found.push({ text, element });
  }
  return found;
}

/** Where an element's own text runs, without its icons and its padding. */
function ownTextBox(element: Element): DOMRect | null {
  const texts = [...element.childNodes].filter(
    (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
  );
  const [first, last] = [texts[0], texts.at(-1)];
  if (!first || !last) return null;
  const range = document.createRange();
  range.setStartBefore(first);
  range.setEndAfter(last);
  return range.getBoundingClientRect();
}

/** WCAG asks for 4.5. The 0.1 is for tints that round to just under it. */
const READABLE = 4.4;
const INVISIBLE = 1.3;
const KEPT_CONTRAST = 0.75;

/** Text nobody can see, and text whose colour was made for the page but lies on another surface. */
function faintText(root: Element): string[] {
  const page = colourOf(getComputedStyle(document.body).backgroundColor);
  return textIn(root).flatMap(({ text, element }) => {
    if (element.closest(":disabled, [data-disabled], [aria-disabled=true]")) return [];
    const behind = backgroundsOf(element);
    if (behind.length === 0) return [];
    const { rgb, alpha } = colourOf(getComputedStyle(element).color);
    const ink = { rgb, alpha: alpha * opacityOf(element) };
    // Where the text lies on a gradient is not known, so it counts as if on the best of its colours.
    const ratio = Math.max(...behind.map((colour) => contrast(over(ink, colour), colour)));
    const onPage = contrast(over(ink, page), page);
    const isMisplaced = ratio < READABLE && ratio < onPage * KEPT_CONTRAST;
    if (ratio >= INVISIBLE && !isMisplaced) return [];
    return [
      `"${text.slice(0, 40)}" in ${nameOf(element)} has a contrast of ${round(ratio)}, and ${round(onPage)} on the page`,
    ];
  });
}

const COLOURED = 0.05;

/** A Status shown on a tint of its colour takes its ink from the same colour. */
function clashingTints(root: Element): string[] {
  return textIn(root).flatMap(({ text, element }) => {
    const { color, backgroundColor } = getComputedStyle(element);
    const tint = colourOf(backgroundColor);
    const [ink, fill] = [hueOf(colourOf(color)), hueOf(tint)];
    if (tint.alpha === 0 || ink.chroma < COLOURED || fill.chroma < COLOURED) return [];
    const apart = Math.abs(((ink.hue - fill.hue + 540) % 360) - 180);
    if (apart < 45) return [];
    return [
      `"${text.slice(0, 40)}" in ${nameOf(element)}: ink and tint are ${round(apart)}° apart`,
    ];
  });
}

// --- Room

const CONTENT = "a, button, input, select, textarea, [role=button], h1, h2, h3, p, label, img";
const CONTROLS = "a[href], button, input, select, textarea";

/** What makes the page scroll sideways, and what is cut off by, or wider than, the box it is in. */
function tooWide(root: Element): string[] {
  const page = document.documentElement;
  const past = round(page.scrollWidth - page.getBoundingClientRect().width);
  const wide = past > 0 ? [`the page scrolls ${past}px sideways`] : [];
  for (const element of drawnIn(root)) {
    if (!element.matches(CONTENT)) continue;
    const box = element.getBoundingClientRect();
    const holder = ancestorsOf(element).find(
      (ancestor) => getComputedStyle(ancestor).overflowX !== "visible",
    );
    if (!holder || holder.clientWidth === 0) continue;
    const { overflowX, textOverflow } = getComputedStyle(holder);
    if (overflowX === "auto" || overflowX === "scroll") {
      if (box.width > holder.clientWidth + 1)
        wide.push(
          `${nameOf(element)} is ${round(box.width)}px in a ${holder.clientWidth}px scroller`,
        );
      continue;
    }
    if (textOverflow === "ellipsis") continue;
    const { left } = holder.getBoundingClientRect();
    const cutOff = Math.max(
      left - box.left,
      box.right - (left + holder.clientLeft + holder.clientWidth),
    );
    if (element.matches(CONTROLS) && cutOff > 1)
      wide.push(`${nameOf(element)} is cut off by ${round(cutOff)}px in ${nameOf(holder)}`);
  }
  return wide;
}

/** Pictures or people that overlap in a stack are all as wide as each other. */
function unevenStacks(root: Element): string[] {
  return [...root.querySelectorAll("*")].flatMap((parent) => {
    const boxes = [...parent.children].filter(isDrawn).map((child) => ({
      child,
      box: child.getBoundingClientRect(),
    }));
    return boxes.slice(1).flatMap(({ child, box }, index) => {
      const before = boxes[index]?.box;
      if (!before || px(getComputedStyle(child).marginLeft) >= 0) return [];
      const overlap = before.right - box.left;
      const isStacked =
        overlap > 1 &&
        overlap < Math.min(before.width, box.width) * 0.75 &&
        box.left > before.left + 1 &&
        Math.abs(before.top - box.top) < 1 &&
        Math.abs(before.height - box.height) < 1;
      if (!isStacked || Math.abs(before.width - box.width) <= 1) return [];
      return [`${nameOf(child)} is ${round(box.width)}px in a stack of ${round(before.width)}px`];
    });
  });
}

const OUT_OF_LINE = 8;
const ROW = "tr, [role=row]";
/** A demo on the homepage is one table, however its rows nest. */
const TABLE = "table, .ss-stage";

/** Rows of one table show the same part, such as a Status, at the same place. */
function strayColumns(root: Element): string[] {
  return [...root.querySelectorAll(TABLE)].flatMap((table) => {
    const parts = new Map<string, { row: Element; element: Element }[]>();
    const rows = drawnIn(table).filter(
      (box) =>
        box.closest(TABLE) === table &&
        !box.querySelector(TABLE) &&
        (box.matches(ROW) ||
          (getComputedStyle(box).display === "grid" &&
            box.childElementCount > 3 &&
            box.getBoundingClientRect().height < 80)),
    );
    for (const row of rows) {
      for (const element of drawnIn(row)) {
        const name =
          element.getAttribute("class") ??
          `${element.parentElement?.getAttribute("class")} > ${element.tagName}`;
        if (!element.textContent?.trim() || element.closest(ROW) !== row.closest(ROW)) continue;
        const column = element.closest("td")?.cellIndex ?? "";
        const same = parts.get(`${column} ${name}`) ?? [];
        parts.set(`${column} ${name}`, [...same, { row, element }]);
      }
    }
    return [...parts.values()].flatMap((same) => {
      const inOneRow = new Set(same.map(({ row }) => row)).size < same.length;
      if (inOneRow) return [];
      // A heading that is only text and a cell with a picture beside it start at the same edge.
      const areTexts = same.every(({ element }) => ownTextBox(element));
      const [first, ...others] = same.map(({ element }) => ({
        element,
        box: (areTexts && ownTextBox(element)) || element.getBoundingClientRect(),
      }));
      const stray = others.find(
        ({ box }) =>
          first &&
          Math.abs(box.left - first.box.left) > OUT_OF_LINE &&
          Math.abs(box.right - first.box.right) > OUT_OF_LINE,
      );
      if (!first || !stray) return [];
      const by = round(stray.box.left - first.box.left);
      return [`${nameOf(stray.element)} is ${by}px off ${nameOf(first.element)} in a row above it`];
    });
  });
}

/** Buttons of the open panel that its own list of suggestions lies over. */
function coveredButtons(root: Element): string[] {
  const field = document.activeElement;
  const panel = field?.closest("[data-slot=popover-content], [role=dialog]");
  const list = [...document.querySelectorAll("[role=listbox]")].find(isDrawn);
  if (!panel || !list || !root.contains(panel)) return [];
  return [...panel.querySelectorAll("button")].filter(isDrawn).flatMap((button) => {
    const { left, top, width, height } = button.getBoundingClientRect();
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    return hit && !panel.contains(hit) ? [`${nameOf(button)} lies under ${nameOf(hit)}`] : [];
  });
}

// --- Corners

const CORNERS = [
  ["borderTopLeftRadius", "left", "top"],
  ["borderTopRightRadius", "right", "top"],
  ["borderBottomRightRadius", "right", "bottom"],
  ["borderBottomLeftRadius", "left", "bottom"],
] as const;

type Outline = {
  readonly box: DOMRect;
  readonly radii: readonly number[];
  readonly border: number;
};

const shadowsOf = ({ boxShadow }: CSSStyleDeclaration): string[] =>
  boxShadow === "none"
    ? []
    : boxShadow
        .split(/,(?![^(]*\))/u)
        .filter(
          (shadow) =>
            /[1-9][\d.]*px/u.test(shadow) &&
            colourOf(shadow.replace(/-?[\d.]+px.*$/u, "").trim()).alpha > 0,
        );

/** The corners an element shows, or null when nothing of it is painted. */
function readOutline(element: Element): Outline | null {
  const style = getComputedStyle(element);
  const isPainted =
    colourOf(style.backgroundColor).alpha > 0 ||
    (px(style.borderTopWidth) > 0 && colourOf(style.borderTopColor).alpha > 0) ||
    shadowsOf(style).length > 0 ||
    // A button with no surface of its own shows its corners when it is pointed at.
    (element.matches("button") && style.borderRadius !== "0px") ||
    element instanceof HTMLImageElement;
  if (!isPainted) return null;
  const box = element.getBoundingClientRect();
  const [width, height] =
    element instanceof HTMLElement
      ? [element.offsetWidth, element.offsetHeight]
      : [box.width, box.height];
  const most = Math.min(width, height) / 2;
  const radii = CORNERS.map(([corner]) => {
    const value = style[corner];
    return Math.min(most, value.endsWith("%") ? (px(value) / 100) * width : px(value));
  });
  return { box, radii, border: px(style.borderTopWidth) };
}

/** How far the two gaps beside a corner may differ before the two boxes are no longer nested. */
const UNLEVEL = 2.5;
const UNEVEN = 1.7;
const NESTLED = 0.6;

function strayCorner(inner: Outline, outer: Outline, isClipped: boolean): string | undefined {
  const strays = CORNERS.flatMap(([corner, x, y], index) => {
    const [outerRadius = 0, radius = 0] = [outer.radii[index], inner.radii[index]];
    const across = Math.abs(outer.box[x] - inner.box[x]);
    const down = Math.abs(outer.box[y] - inner.box[y]);
    if (Math.abs(across - down) > UNLEVEL || across > outerRadius * NESTLED) return [];
    const follows = Math.max(0, outerRadius - across);
    const isPill = radius >= Math.min(inner.box.width, inner.box.height) / 2 - 0.5;
    // A box that hides its overflow rounds what lies against its edge.
    const isCutOff = isClipped && across <= outer.border + 1 && radius < follows;
    if (isPill || isCutOff || Math.abs(radius - follows) <= UNEVEN) return [];
    return [`${corner} ${round(radius)}px, ${round(follows)}px would follow`];
  });
  return strays[0];
}

/** A rounded box inside another keeps the same distance around the corner: outer radius less gap. */
function strayCorners(root: Element): string[] {
  const outlines = new Map<Element, Outline | null>();
  const outlineOf = (element: Element) => {
    const known = outlines.get(element);
    if (known !== undefined) return known;
    const read = readOutline(element);
    outlines.set(element, read);
    return read;
  };
  return drawnIn(root).flatMap((element) => {
    const inner = outlineOf(element);
    if (!inner) return [];
    let isClipped = false;
    for (const holder of ancestorsOf(element)) {
      isClipped ||= getComputedStyle(holder).overflowX !== "visible";
      const outer = outlineOf(holder);
      if (!outer || Math.max(...outer.radii) <= 2) continue;
      const stray = strayCorner(inner, outer, isClipped);
      return stray ? [`${nameOf(element)} in ${nameOf(holder)}: ${stray}`] : [];
    }
    return [];
  });
}

// --- Focus

const CONTROL_ROLES =
  "button, link, checkbox, radio, switch, tab, combobox, slider, menuitem, option";
const FOCUSABLE = [
  "a[href], button, input, select, textarea",
  ...CONTROL_ROLES.split(", ").map((role) => `[role=${role}]`),
].join(",");
const LOOKS = [
  "outlineStyle",
  "outlineWidth",
  "outlineColor",
  "boxShadow",
  "backgroundColor",
  "borderTopColor",
  "borderBottomColor",
  "textDecorationLine",
  "opacity",
  "stroke",
] as const;

function lookOf(element: Element): string {
  const near = [
    element,
    ...[...element.querySelectorAll("*")].slice(0, 12),
    ...[...ancestorsOf(element)].slice(0, 5),
  ];
  return near
    .flatMap((box) =>
      [null, "::before", "::after"].map((part) => {
        const style = getComputedStyle(box, part);
        return LOOKS.map((look) =>
          look.startsWith("outline") && style.outlineStyle === "none" ? "" : style[look],
        ).join(",");
      }),
    )
    .join("|");
}

/** Whether a control that is itself see-through, such as a file field, has something drawn over it. */
function showsFor(element: Element): boolean {
  const { left, top, width, height } = element.getBoundingClientRect();
  return ancestorsOf(element)
    .take(2)
    .some((box) =>
      [...box.children].some((other) => {
        if (other === element || other.contains(element) || !isDrawn(other)) return false;
        const at = other.getBoundingClientRect();
        const [x, y] = [left + width / 2, top + height / 2];
        return at.left <= x && x <= at.right && at.top <= y && y <= at.bottom;
      }),
    );
}

/** One of each kind of control, with and without the focus of a keyboard. */
function unseenFocus(root: Element): string[] {
  const before = document.activeElement;
  const kinds = new Set<string>();
  const unseen = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].flatMap((element) => {
    // What only appears under the pointer has to appear with the focus too.
    if (element.tabIndex < 0 || !element.checkVisibility({ visibilityProperty: true })) return [];
    if (element.closest(".sr-only")) return [];
    if (element.matches(":disabled, [data-highlighted]")) return [];
    const { width, height } = element.getBoundingClientRect();
    if (width < 2 || height < 2) return [];
    const kind = [element, element.parentElement, element.firstElementChild]
      .map((box) => box?.getAttribute("class"))
      .join("|");
    if (kinds.has(kind)) return [];
    kinds.add(kind);
    element.blur();
    const rest = lookOf(element);
    element.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
    if (document.activeElement !== element) return [];
    const isChanged = lookOf(element) !== rest;
    // A control that fades in is still see-through at this moment.
    for (const animation of document.getAnimations().filter(isPassing)) animation.finish();
    const isSeen = isChanged && (isDrawn(element) || showsFor(element));
    element.blur();
    return isSeen ? [] : [`${nameOf(element)} looks the same with the focus`];
  });
  if (before instanceof HTMLElement) before.focus({ preventScroll: true });
  return [...new Set(unseen)];
}

// --- Standing still

type Place = { readonly left: number; readonly top: number };
/** An element with nothing of its own to see shows its move only by the text it still holds. */
type ElementPlace = Place & { readonly unpainted: string | null };
type Places = {
  readonly texts: ReadonlyMap<string, Place>;
  readonly elements: ReadonlyMap<Element, ElementPlace>;
};

/**
 * Where each element in the window and each text that is on the page once stands, to compare two
 * moments. An element keeps its place across the page out of it, because one that is centred moves
 * that way when only its own content changes.
 */
function placesIn(root: Element): Places {
  const texts = new Map<string, Place>();
  const twice = new Set<string>();
  for (const { text, element } of textIn(root)) {
    if (texts.has(text)) twice.add(text);
    const { left, top } = ownTextBox(element) ?? element.getBoundingClientRect();
    texts.set(text, { left, top });
  }
  for (const text of twice) texts.delete(text);
  const elements = new Map(
    drawnIn(root).flatMap((element) => {
      const { top } = element.getBoundingClientRect();
      const isInSight = top >= 0 && top < window.innerHeight;
      if (!isInSight || element.closest("svg")) return [];
      const unpainted = readOutline(element) ? null : (element.textContent?.trim() ?? "");
      return [[element, { left: 0, top, unpainted }] as const];
    }),
  );
  return { texts, elements };
}

function movesOf<Key>(
  before: ReadonlyMap<Key, Place>,
  after: ReadonlyMap<Key, Place>,
  name: (key: Key) => string,
): string[] {
  return [...before].flatMap(([key, from]) => {
    const to = after.get(key);
    if (!to) return [];
    const [across, down] = [to.left - from.left, to.top - from.top];
    if (Math.abs(across) <= 1 && Math.abs(down) <= 2) return [];
    return [`${name(key)} moved ${round(across)}px across and ${round(down)}px down`];
  });
}

/** React may keep a bare box and fill it with other content, which then only looks swapped. */
const isRefilled = (from: ElementPlace, to: ElementPlace | undefined) =>
  from.unpainted !== null &&
  to !== undefined &&
  to.unpainted !== null &&
  from.unpainted !== to.unpainted;

const moved = (before: Places, after: Places): string[] => [
  ...movesOf(before.texts, after.texts, (text) => `"${text.slice(0, 40)}"`),
  ...movesOf(
    new Map(
      [...before.elements].filter(([box, from]) => !isRefilled(from, after.elements.get(box))),
    ),
    after.elements,
    nameOf,
  ),
];

const RULES = {
  faintText,
  clashingTints,
  tooWide,
  unevenStacks,
  strayColumns,
  strayCorners,
  coveredButtons,
  unseenFocus,
};
export type Rule = keyof typeof RULES;

const errors: string[] = [];
window.addEventListener("error", ({ message }) => errors.push(message));
window.addEventListener("unhandledrejection", ({ reason }) => errors.push(String(reason)));

const keptAtWidth = new Map<number, Places>();

let answering = 0;
const send = window.fetch.bind(window);
window.fetch = Object.assign(
  async (...request: Parameters<typeof fetch>) => {
    answering += 1;
    try {
      return await send(...request);
    } finally {
      answering -= 1;
    }
  },
  { preconnect: () => {} },
);

const isPassing = ({ playState, timeline, effect }: Animation) =>
  playState === "running" &&
  timeline instanceof DocumentTimeline &&
  effect?.getComputedTiming().iterations !== Infinity;
const frame = () =>
  new Promise((resolve) => {
    requestAnimationFrame(resolve);
  });

/** What starts over this often without a quiet moment never ends, on a fast machine or a slow one. */
const NEVER_ENDS_AFTER = 300;

/** Waits until no answer, font or new element is on its way, and ends each passing animation. */
async function settled({ withAnswers = true } = {}): Promise<void> {
  let changed: Element | null = null;
  const watcher = new MutationObserver(([change]) => {
    if (change?.target instanceof Element) changed = change.target;
  });
  watcher.observe(document.body, { childList: true, subtree: true });
  const restarts = new Map<Element, number>();
  for (let quiet = 0; quiet < 3;) {
    changed = null;
    await frame();
    const passing = document.getAnimations().filter(isPassing);
    for (const animation of passing) animation.finish();
    const animated = passing[0]?.effect instanceof KeyframeEffect ? passing[0].effect.target : null;
    const restless: Element | null = changed ?? animated;
    if (restless) {
      const times = (restarts.get(restless) ?? 0) + 1;
      restarts.set(restless, times);
      if (times > NEVER_ENDS_AFTER)
        throw new Error(
          `The page never settles: ${changed ? "new elements in" : "the animation of"} ${nameOf(restless)}`,
        );
    }
    const isWaiting = (withAnswers && answering > 0) || document.fonts.status === "loading";
    quiet = restless || isWaiting || passing.length > 0 ? 0 : quiet + 1;
  }
  watcher.disconnect();
}

/** Waits until something matches, or until the page has let this much of its own time pass. */
async function shownWithin(selector: string, ms: number): Promise<void> {
  const isTimeUp = new Promise<true>((resolve) => {
    setTimeout(resolve, ms, true);
  });
  for (let isOver = false; !isOver && !document.querySelector(selector);) {
    isOver = await Promise.race([isTimeUp, frame().then(() => false)]);
  }
}

const MOST_NAMED = 5;

const audit = {
  settled,
  shownWithin,
  look: (rules: readonly Rule[], within = "body"): string[] => {
    const root = [...document.querySelectorAll(within)].findLast(isDrawn);
    if (!root) return [`nothing matches ${within}`];
    return rules.flatMap((rule) => RULES[rule](root).map((line) => `${rule}: ${line}`));
  },
  keepPlaces: () => {
    keptAtWidth.set(window.innerWidth, placesIn(document.body));
  },
  moved: () => {
    const kept = keptAtWidth.get(window.innerWidth);
    return kept ? moved(kept, placesIn(document.body)).slice(0, MOST_NAMED) : [];
  },
  errors: () => errors.splice(0).map((message) => `error: ${message}`),
};

declare global {
  interface Window {
    audit: typeof audit;
  }
}
window.audit = audit;
