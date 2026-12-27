import type { AnyTaggedError, TaggedErrorInstance } from "better-result";
import { tagged } from "./tagged";

export type Category =
  | "bad_request"
  | "forbidden"
  | "conflict"
  | "payload_too_large"
  | "not_found"
  | "too_many_requests";

type NoFixedProps = { readonly message?: never; readonly category?: never };
type ArgsOf<P> = keyof P extends never ? [props?: NoFixedProps] : [props: P & NoFixedProps];

export type AnyFailure = AnyTaggedError & { readonly category: Category };

type FailureClass<
  Tag extends string,
  C extends Category,
  M extends string,
  A extends object,
> = new (
  ...args: ArgsOf<A>
) => TaggedErrorInstance<Tag, A & { readonly message: M; readonly category: C }>;

const isMessageOf = <A>(
  message: string | ((props: A) => string),
): message is (props: A) => string => typeof message === "function";

export function Failure<
  const Tag extends string,
  const C extends Category,
  const M extends string,
  A extends object = Record<never, never>,
>(tag: Tag, category: C, message: M | ((props: A) => M)): FailureClass<Tag, C, M, A> {
  const Declared: abstract new (...args: ArgsOf<A>) => AnyFailure = class extends tagged(tag)<{
    readonly message: string;
  }> {
    readonly category = category;

    constructor(...[props]: ArgsOf<A>) {
      const fields = (props ?? {}) as A;
      super({ ...fields, message: isMessageOf(message) ? message(fields) : message });
    }
  };
  // The class carries `category` and builds `message` from `message`, so its instances are
  // these literal types; TS cannot follow the literals through the class expression.
  return Declared as FailureClass<Tag, C, M, A>;
}
