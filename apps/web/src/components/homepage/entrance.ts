/** When the page's entrance began on the document's clock. It is `over` once it has played. */
let began: number | "over" | undefined;

const STILL = new Set(["home-enter-open", "home-enter-draw", "home-enter-lines"]);

function parts(root: Element | null): readonly CSSAnimation[] {
  return (root?.getAnimations({ subtree: true }) ?? []).filter(
    (part): part is CSSAnimation =>
      part instanceof CSSAnimation && part.animationName.startsWith("home-enter"),
  );
}

/** The page arrives with its entrance already playing in the markup that React is about to replace. */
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

/** Goes on with the entrance where the markup was, or leaves it out when it has played before. */
export function joinEntrance(): void {
  for (const part of parts(document.querySelector(".home-hero"))) {
    if (began === "over") part.finish();
    else if (began !== undefined) part.startTime = began;
  }
  began = "over";
}

/** Settles once the empty shelf stands still, ready for its 3D twin. Its cubes may still be opening. */
export async function cabinetStands(): Promise<void> {
  const moving = parts(document.querySelector(".home-cabinet")).filter(
    ({ animationName }) => !STILL.has(animationName),
  );
  await Promise.allSettled(moving.map(({ finished }) => finished));
}
