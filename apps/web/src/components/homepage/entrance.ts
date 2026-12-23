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
export function noteEntrance(): void {
  const hero = document.querySelector(".home-hero");
  if (!hero) return;
  const playing = parts(hero);
  const starts = playing
    .filter(({ startTime }) => startTime !== null)
    .map(({ startTime }) => Number(startTime));
  // One that has not had its first frame yet has no start, and simply starts again.
  if (playing.length === 0) began = "over";
  else if (starts.length > 0) began = Math.min(...starts);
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
