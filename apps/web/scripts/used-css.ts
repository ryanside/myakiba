/** At-rules whose body is more rules. */
const GROUP = /^@(?:media|supports|layer|container|starting-style)\b/u;

type Rule = { readonly head: string; readonly body: string | null };

/** Where a block's body opens, or -1 for a statement, and where it ends. */
type Block = { readonly open: number; readonly end: number };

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

/** The selectors of a list, without what stands in brackets: `:not(.a, .b)` asks for neither. */
function selectorsOf(head: string): readonly string[] {
  let bare = head.replaceAll(/\\./gu, (escaped) => (/[(),]/u.test(escaped) ? "\\_" : escaped));
  let before = "";
  while (before !== bare) {
    before = bare;
    bare = bare.replaceAll(/\([^()]*\)/gu, "");
  }
  return bare.split(",");
}

const plain = (name: string) => name.replaceAll(/[^\w-]/gu, "_");

/**
 * The rules of a built stylesheet that a page's markup can use, for its first paint. It keeps a rule when the
 * markup has every class the rule names, so it can keep too much and never too little.
 */
export function usedCss(css: string, html: string): string {
  const classes = new Set(
    [...html.matchAll(/class="([^"]*)"/gu)].flatMap(([, names = ""]) =>
      names
        .replaceAll("&amp;", "&")
        .replaceAll("&gt;", ">")
        .replaceAll("&#x27;", "'")
        .split(/\s+/u)
        .map(plain),
    ),
  );
  const named = (selector: string) =>
    [...selector.matchAll(/\.((?:\\.|[\w-])+)/gu)].map(([, name = ""]) =>
      plain(name.replaceAll(/\\(.)/gu, "$1")),
    );
  const kept = (rules: readonly Rule[]): string =>
    rules
      .map(({ head, body }) => {
        if (body === null) return head.startsWith("@layer") ? `${head};` : "";
        if (GROUP.test(head)) {
          const inner = kept(rulesOf(body));
          return inner === "" ? "" : `${head}{${inner}}`;
        }
        if (head.startsWith("@font-face")) return "";
        if (head.startsWith("@")) return `${head}{${body}}`;
        const used = selectorsOf(head).some((selector) =>
          named(selector).every((name) => classes.has(name)),
        );
        return used ? `${head}{${body}}` : "";
      })
      .join("");
  const first = kept(rulesOf(css.replaceAll(/\/\*[\s\S]*?\*\//gu, "")));
  // Animations and typed properties count once a rule that stayed names them.
  return first.replaceAll(
    /@(?:property|keyframes) ([\w-]+)\s*\{(?:[^{}]|\{[^{}]*\})*\}/gu,
    (rule, name: string) =>
      first.split(new RegExp(`(?<![\\w-])${name}(?![\\w-])`, "u")).length > 2 ? rule : "",
  );
}
