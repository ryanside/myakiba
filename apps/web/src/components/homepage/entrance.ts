let began: number | "over" | undefined;

function parts(root: Element | null): readonly CSSAnimation[] {
  return (root?.getAnimations({ subtree: true }) ?? []).filter(
    (part): part is CSSAnimation =>
      part instanceof CSSAnimation && part.animationName.startsWith("home-enter"),
  );
}

export async function noteEntrance(): Promise<void> {
  const hero = document.querySelector(".home-hero");
  if (!hero) return;
  const [first] = parts(hero);
  if (!first) {
    began = "over";
    return;
  }
  // It has no start until its first frame, and one that is replaced before that simply starts again.
  const [ready] = await Promise.allSettled([first.ready]);
  if (ready.status === "fulfilled" && began === undefined) began = Number(first.startTime);
}

export function joinEntrance(): void {
  for (const part of parts(document.querySelector(".home-hero"))) {
    if (began === "over") part.finish();
    else if (began !== undefined) part.startTime = began;
  }
  began = "over";
}

export async function cabinetStands(): Promise<void> {
  const moving = parts(document.querySelector(".home-cabinet"));
  await Promise.allSettled(moving.map(({ finished }) => finished));
}
