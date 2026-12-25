import Edit03Icon from "@hugeicons/core-free-icons/Edit03Icon";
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

type SentTags = {
  readonly opening: readonly string[];
  readonly tags: readonly string[];
};

type Session = {
  readonly count: number;
  readonly stage: "open" | "closed" | "closedAfterFailedSave";
  readonly draft: SentTags & { readonly typed: string };
  readonly newestSent: SentTags | null;
};

export function PopoverTagsCell({
  value,
  onSubmit,
  placeholder,
  children,
}: PopoverTagsCellProps): React.JSX.Element {
  const [session, setSession] = useState<Session>({
    count: 0,
    stage: "closed",
    draft: { opening: value, tags: value, typed: "" },
    newestSent: null,
  });
  const liveSession = useRef(session);
  const changeSession = (change: Partial<Session>) => {
    liveSession.current = { ...liveSession.current, ...change };
    setSession(liveSession.current);
  };
  const changeDraft = (change: Partial<Session["draft"]>) =>
    changeSession({ draft: { ...liveSession.current.draft, ...change } });
  const [popup, setPopup] = useState<HTMLDivElement | null>(null);
  const isBlank = value.length === 0;

  const open = () => {
    const { count, stage, newestSent } = liveSession.current;
    const failed = stage === "closedAfterFailedSave" ? newestSent : null;
    const tags = failed && sameValue(failed.opening, value) ? failed.tags : value;
    changeSession({
      count: count + 1,
      stage: "open",
      draft: { opening: value, tags, typed: "" },
    });
  };
  const takeOpenDraft = () => {
    const { stage, draft } = liveSession.current;
    if (stage !== "open") return null;
    changeSession({ stage: "closed" });
    return draft;
  };
  const rebaseReopenedDraft = (opening: readonly string[]) => changeDraft({ opening });
  const save = async () => {
    const draft = takeOpenDraft();
    if (draft === null) return;
    const { opening } = draft;
    const tags = withChip(draft.tags, draft.typed, SAVED_TAG_LIMITS.maxValues);
    if (sameValue(opening, tags)) return;
    const sent = { opening, tags };
    changeSession({ newestSent: sent });
    const saved = await onSubmit([...tags]);
    if (saved.isOk() || liveSession.current.newestSent !== sent) return;
    if (liveSession.current.stage === "open") rebaseReopenedDraft(opening);
    else changeSession({ stage: "closedAfterFailedSave" });
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", !isBlank && "py-1")}>
      {children}
      <Popover
        open={session.stage === "open"}
        onOpenChange={(next, { reason }) => {
          if (next) open();
          else if (reason === "escape-key") takeOpenDraft();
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
              values={session.draft.tags}
              onValuesChange={(tags) => changeDraft({ tags })}
              onTextChange={(typed) => changeDraft({ typed })}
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
