/** Every word on the gachapon machine beside the questions. */
export const CAPSULE_COPY = {
  crank: "Turn crank",
  coinsLeft: (coins: number) => (coins === 1 ? "1 coin left" : `${coins} coins left`),
  usedUp: "Out of coins. No change machine.",
  found: (toy: string) => `You got ${/^[aeiou]/i.test(toy) ? "an" : "a"} ${toy.toLowerCase()}.`,
  foundAgain: (toy: string) => `Another ${toy.toLowerCase()}.`,
  shelf: "Shelf",
  shelfCount: (found: number, all: number) => (found < all ? `${found} of ${all}` : "Full set."),
  /** In the order the toys are drawn in `toys.ts`. */
  toys: [
    "Sitting cat",
    "Rabbit",
    "Rubber duck",
    "Dinosaur",
    "Prize figure",
    "Daruma",
    "Robot",
    "Arcade cabinet",
  ],
} as const;
