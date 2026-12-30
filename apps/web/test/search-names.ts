import type { AnyRoute } from "@tanstack/react-router";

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
