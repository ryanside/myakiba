/** At-rules whose body is more rules. */
const GROUP = /^@(?:media|supports|layer|container|starting-style)\b/u;

/** Pseudo-classes whose selectors the element must also match. `:not` asks for nothing. */
const ALSO = /^:(?:is|where|has)$/u;

/** Parts that only a form field has. A selector can name them alone. */
const FIELD_PART =
  /^::?-?(?:webkit-(?:date|calendar|search|inner|outer)|file-selector|placeholder|moz-ui)/u;

const STATE = /:(?:hover|active|focus)/u;

type Rule = { readonly head: string; readonly body: string | null };

/** Where a block's body opens, or -1 for a statement, and where it ends. */
type Block = { readonly open: number; readonly end: number };

/** What one step of a selector asks of an element. `a.card[data-open]` asks for all three. */
type Wanted = {
  readonly tag: string | undefined;
  readonly classes: readonly string[];
  /** Names, with the value where the selector asks for exactly that one. */
  readonly attributes: readonly (readonly [string, string | undefined])[];
};

/** Whether the page can have an element like that. */
type Page = (wanted: Wanted) => boolean;

type Options = {
  /** Text outside the stylesheet that reads its variables. A variable nothing reads is left out. */
  readonly readers: string;
  /** Leaves out what shows only under a pointer, a press or the keyboard's focus, and in print. */
  readonly atRest?: boolean;
};

/** The block or statement that starts at `from`. */
function blockAt(css: string, from: number): Block {
  let depth = 0;
  let open = -1;
  let quote = "";
  for (let i = from; i < css.length; i++) {
    const at = css.charAt(i);
    if (at === "\\") i += 1;
    else if (quote !== "") quote = at === quote ? "" : quote;
    else if (at === '"' || at === "'") quote = at;
    else if (at === ";" && depth === 0) return { open, end: i };
    else if (at === "{") {
      if (depth === 0) open = i;
      depth += 1;
    } else if (at === "}") {
      depth -= 1;
      if (depth === 0) return { open, end: i };
    }
  }
  return { open, end: css.length };
}

function rulesOf(css: string): readonly Rule[] {
  const rules: Rule[] = [];
  let at = 0;
  while (at < css.length) {
    const { open, end } = blockAt(css, at);
    const head = css.slice(at, open === -1 ? end : open).trim();
    if (head !== "") rules.push({ head, body: open === -1 ? null : css.slice(open + 1, end) });
    at = end + 1;
  }
  return rules;
}

/** Splits at a character of `marks` that stands in no brackets and no string. */
function splitAt(text: string, marks: string): readonly string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const at = text.charAt(i);
    if (at === "\\") i += 1;
    else if (quote !== "") quote = at === quote ? "" : quote;
    else if (at === '"' || at === "'") quote = at;
    else if ("([{".includes(at)) depth += 1;
    else if (")]}".includes(at)) depth -= 1;
    else if (depth === 0 && marks.includes(at)) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter((part) => part !== "");
}

/** Class names are compared with every sign as `_`, so escapes and entities cannot get in the way. */
const plain = (name: string) => name.replaceAll(/[^\w-]/gu, "_");
const unescaped = (selector: string) => selector.replaceAll(/\\(?:[\da-f]{1,6}\s?|.)/giu, "_");

/** One step of a selector: itself, and the selectors its `:is()`, `:where()` and `:has()` hold. */
type Step = { readonly bare: string; readonly also: readonly string[] };

function stepOf(step: string): Step {
  const also: string[] = [];
  let bare = "";
  let depth = 0;
  let start = 0;
  let name = "";
  for (let i = 0; i < step.length; i++) {
    const at = step.charAt(i);
    if (at === "(") {
      if (depth === 0) {
        name = /:?[\w-]*$/u.exec(bare)?.[0] ?? "";
        start = i + 1;
      }
      depth += 1;
    } else if (at === ")") {
      depth -= 1;
      if (depth === 0 && ALSO.test(name)) also.push(step.slice(start, i));
    } else if (depth === 0) bare += at;
  }
  return { bare, also };
}

function wantedBy(bare: string): Wanted {
  const named = bare.replaceAll(/\[[^\]]*\]|::?[\w-]+/gu, "");
  return {
    tag: /^[a-z][\w-]*/iu.exec(named)?.[0].toLowerCase(),
    classes: [...named.matchAll(/\.([\w-]+)/gu)].map(([, name = ""]) => name),
    attributes: [...bare.matchAll(/\[([\w-]+)(?:(\W?=)["']?([^"'\]]*))?/gu)].map(
      ([, name = "", sign, value]) => [name, sign === "=" ? value : undefined] as const,
    ),
  };
}

/** The page of a finished markup. */
export function pageOf(html: string): Page {
  const elements = [...html.matchAll(/<([a-z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>/giu)].map(
    ([, tag = "", written = ""]) => {
      const attributes = new Map(
        [...written.matchAll(/([\w:-]+)(?:="([^"]*)")?/gu)].map(([, name = "", value = ""]) => [
          name.toLowerCase(),
          value
            .replaceAll("&gt;", ">")
            .replaceAll("&lt;", "<")
            .replaceAll("&quot;", '"')
            .replaceAll("&#x27;", "'")
            .replaceAll("&amp;", "&"),
        ]),
      );
      const classes = new Set((attributes.get("class") ?? "").split(/\s+/u).map(plain));
      return { tag: tag.toLowerCase(), attributes, classes };
    },
  );
  return ({ tag, classes, attributes }) =>
    elements.some(
      (element) =>
        (tag === undefined || element.tag === tag) &&
        classes.every((name) => element.classes.has(name)) &&
        attributes.every(
          ([name, value]) =>
            element.attributes.has(name) &&
            (value === undefined || element.attributes.get(name) === value),
        ),
    );
}

/** The page that code will draw. It can have any element, with the classes that the code spells out. */
export function pageFrom(code: string): Page {
  const words = new Set([...code.matchAll(/[^\s"'`]+/gu)].map(([word]) => plain(word)));
  return ({ classes }) => classes.every((name) => words.has(name));
}

/**
 * The rules of a built stylesheet that a page can use. A rule stays when the page can have an element for every
 * step of its selector, wherever those elements stand, so it can keep too much and never too little.
 */
export function usedCss(css: string, page: Page, { readers, atRest = false }: Options): string {
  const known = new Map<string, boolean>();
  const found = (step: string): boolean => {
    const { bare, also } = stepOf(step);
    if (atRest && STATE.test(bare)) return false;
    if (FIELD_PART.test(bare.replace(/^\*/u, "")))
      return page({ tag: "input", classes: [], attributes: [] });
    return page(wantedBy(bare)) && also.every(matches);
  };
  const matchesStep = (step: string): boolean => {
    const before = known.get(step);
    if (before !== undefined) return before;
    const now = found(step);
    known.set(step, now);
    return now;
  };
  const matches = (selectors: string): boolean =>
    splitAt(selectors, ",").some((selector) => splitAt(selector, " >+~").every(matchesStep));

  const kept = (rules: readonly Rule[]): string =>
    rules
      .map(({ head, body }) => {
        if (body === null) return head.startsWith("@layer") ? `${head};` : "";
        if (GROUP.test(head)) {
          if (atRest && /^@media print\b/u.test(head)) return "";
          const inner = kept(rulesOf(body));
          return inner === "" ? "" : `${head}{${inner}}`;
        }
        if (head.startsWith("@font-face")) return "";
        if (head.startsWith("@")) return `${head}{${body}}`;
        const used = splitAt(head, ",").filter((selector) => matches(unescaped(selector)));
        return used.length === 0 ? "" : `${used.join(",")}{${body}}`;
      })
      .join("");
  return withoutUnread(kept(rulesOf(css.replaceAll(/\/\*[\s\S]*?\*\//gu, ""))), readers);
}

/** Leaves out the variables, typed properties and animations that nothing names, until none is left. */
function withoutUnread(css: string, readers: string): string {
  const read = new Set([...readers.matchAll(/--[\w-]+/gu)].map(([name]) => name));
  for (const [, name = ""] of css.matchAll(/var\(\s*(--[\w-]+)/gu)) read.add(name);
  const kept = (rules: readonly Rule[]): string =>
    rules
      .map(({ head, body }) => {
        if (body === null) return `${head};`;
        const [at, name = ""] = head.split(/\s+/u);
        if (at === "@property") return read.has(name) ? `${head}{${body}}` : "";
        if (at === "@keyframes") {
          const uses = css.split(new RegExp(`(?<![\\w-])${name}(?![\\w-])`, "u")).length - 1;
          return uses > 1 || readers.includes(name) ? `${head}{${body}}` : "";
        }
        const inner = GROUP.test(head)
          ? kept(rulesOf(body))
          : splitAt(body, ";")
              .filter((line) => {
                const variable = /^(--[\w-]+)\s*:/u.exec(line)?.[1];
                return variable === undefined || read.has(variable);
              })
              .join(";");
        return inner === "" ? "" : `${head}{${inner}}`;
      })
      .join("");
  const less = kept(rulesOf(css));
  return less === css ? css : withoutUnread(less, readers);
}
