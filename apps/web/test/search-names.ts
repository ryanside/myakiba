import type { AnyRoute } from "@tanstack/react-router";

/** What a link cut short, an old bookmark or a hand can put where a page expects something else. */
export const SEARCH_VALUES = [
  "5",
  "-1",
  "nonsense",
  "",
  "true",
  "null",
  "[1]",
  '["a","a"]',
  '{"a":1}',
];

/** The names a page looks for in its search, heard by handing it a search that writes them down. */
export function searchNames(validate: AnyRoute["options"]["validateSearch"]): readonly string[] {
  const names = new Set<string>();
  const listening = new Proxy(
    {},
    {
      get: (_search, name) => {
        names.add(String(name));
      },
      has: (_search, name) => names.add(String(name)).size > 0,
    },
  );
  if (validate === undefined) return [];
  if ("~standard" in validate) validate["~standard"].validate(listening);
  else validate(listening);
  return [...names].filter((name) => /^\w+$/u.test(name));
}
