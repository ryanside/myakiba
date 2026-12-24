import { Edit03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { withChip } from "@/components/ui/chips-input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SuggestionsHost } from "@/components/ui/suggest-input";
import { SAVED_TAG_LIMITS, TagsInput } from "@/components/vocabulary-fields";
import type { Saving } from "@/data/client";
import { editLabel } from "@/hooks/use-inline-edit";
import { sameValue } from "@/lib/changed-fields";
import { cn } from "@/lib/utils";
import { CELL_TRIGGER_CLASS_NAME } from "./cell-trigger";
import { EmptyValue } from "./empty-value";

const ROOM_FOR_SUGGESTIONS = { top: 5, right: 5, bottom: 144, left: 5 };

interface PopoverTagsCellProps {
  readonly value: readonly string[];
  readonly onSubmit: (tags: string[]) => Saving;
  readonly placeholder: string;
  readonly children: ReactNode;
}

type Session = {
  readonly count: number;
  readonly opening: readonly string[];
  readonly tags: readonly string[];
};

export function PopoverTagsCell({
  value,
  onSubmit,
  placeholder,
  children,
}: PopoverTagsCellProps): React.JSX.Element {
  const [isOpen, setIsOpen] = useState(false);
  const [session, setSession] = useState<Session>({ count: 0, opening: value, tags: value });
  const [popup, setPopup] = useState<HTMLDivElement | null>(null);
  const typed = useRef<string | null>(null);
  const sent = useRef<readonly string[] | null>(null);
  const failed = useRef<Pick<Session, "opening" | "tags"> | null>(null);
  const isBlank = value.length === 0;

  const open = () => {
    typed.current = "";
    const kept = failed.current;
    const tags = kept && sameValue(kept.opening, value) ? kept.tags : value;
    setSession(({ count }) => ({ count: count + 1, opening: value, tags }));
    setIsOpen(true);
  };
  const close = () => {
    typed.current = null;
    failed.current = null;
    setIsOpen(false);
  };
  const save = async () => {
    if (typed.current === null) return;
    const tags = withChip(session.tags, typed.current, SAVED_TAG_LIMITS.maxValues);
    close();
    if (sameValue(session.opening, tags)) return;
    sent.current = tags;
    const saved = await onSubmit([...tags]);
    if (saved.isOk() || sent.current !== tags) return;
    const { opening } = session;
    failed.current = { opening, tags };
    setSession((current) => ({ ...current, opening }));
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", !isBlank && "py-1")}>
      {children}
      <Popover
        open={isOpen}
        onOpenChange={(next, { reason }) => {
          if (next) open();
          else if (reason === "escape-key") close();
          else return save();
        }}
      >
        <PopoverTrigger
          render={
            <Button
              variant="ghost"
              size={isBlank ? "default" : "icon-xs"}
              aria-label={isBlank ? editLabel(placeholder, "Tags") : "Edit Tags"}
              className={cn(
                isBlank
                  ? [CELL_TRIGGER_CLASS_NAME, "justify-start"]
                  : "relative text-muted-foreground after:absolute after:-inset-1",
              )}
            >
              {isBlank ? (
                <EmptyValue placeholder={placeholder} />
              ) : (
                <HugeiconsIcon icon={Edit03Icon} aria-hidden="true" />
              )}
            </Button>
          }
        />
        <PopoverContent
          ref={setPopup}
          aria-label="Edit Tags"
          align="start"
          collisionPadding={ROOM_FOR_SUGGESTIONS}
          className="max-h-[max(var(--available-height),11rem)] w-76 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain"
          initialFocus={(openedBy) =>
            openedBy === "touch" ? popup : (popup?.querySelector("input") ?? true)
          }
        >
          <SuggestionsHost value={popup}>
            <TagsInput
              key={session.count}
              aria-label="Tags"
              limits={SAVED_TAG_LIMITS}
              values={session.tags}
              onValuesChange={(tags) => setSession((current) => ({ ...current, tags }))}
              onTextChange={(text) => {
                if (typed.current !== null) typed.current = text;
              }}
              placeholder="Type a tag and press Enter"
            />
          </SuggestionsHost>
          <Button size="sm" className="self-end" onClick={save}>
            Done
          </Button>
        </PopoverContent>
      </Popover>
    </div>
  );
}
