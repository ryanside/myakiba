import type { TaggedErrorClass, TaggedErrorInstance } from "better-result";
import { tagged } from "@myakiba/utils/errors/tagged";

type ExplainedClass<Tag extends string, Props> = Pick<TaggedErrorClass<Tag>, "is"> &
  (new (props: Props) => TaggedErrorInstance<Tag, Props & { readonly message: string }>);

export function explained<Tag extends string, Props extends object>(
  tag: Tag,
  explain: (props: Props) => string,
): ExplainedClass<Tag, Props> {
  const Declared = class extends tagged(tag)<{ message: string }> {
    constructor(props: Props) {
      super({ ...props, message: explain(props) });
    }
  };
  return Declared as ExplainedClass<Tag, Props>;
}
