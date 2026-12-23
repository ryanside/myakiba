export function EmptyValue({
  placeholder,
}: {
  /** What to add, such as "Add shop". Without it a dash says the value is blank. */
  readonly placeholder?: string;
}): React.JSX.Element {
  if (placeholder) return <span className="text-muted-foreground">{placeholder}</span>;
  return <span className="text-muted-foreground/60 dark:text-muted-foreground/40">—</span>;
}
