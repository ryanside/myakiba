export function EmptyValue({ placeholder }: { readonly placeholder?: string }): React.JSX.Element {
  if (placeholder) return <span className="text-muted-foreground">{placeholder}</span>;
  return <span className="text-muted-foreground/60 dark:text-muted-foreground/40">—</span>;
}
