import type { TaggedErrorClass, TaggedErrorInstance } from "better-result";
import { tagged } from "./tagged";

type ExplainedClass<Tag extends string, Props> = Pick<TaggedErrorClass<Tag>, "is"> &
  (new (props: Props) => TaggedErrorInstance<Tag, Props & { readonly message: string }>);

/** Declares an error of these props, whose message `explain` writes from them. */
export function explained<Tag extends string, Props extends object>(
  tag: Tag,
  explain: (props: Props) => string,
): ExplainedClass<Tag, Props> {
  const Declared = class extends tagged(tag)<{ message: string }> {
    constructor(props: Props) {
      super({ ...props, message: explain(props) });
    }
  };
  // The class passes every prop to `tagged`, which TS cannot follow into the fields of a generic Props.
  return Declared as ExplainedClass<Tag, Props>;
}
