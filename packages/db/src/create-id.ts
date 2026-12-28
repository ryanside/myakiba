const LETTERS = "abcdefghijklmnop";
const LETTERS_AND_DIGITS = `${LETTERS}qrstuvwxyz234567`;

export function createId(): string {
  let id = "";
  for (const byte of crypto.getRandomValues(new Uint8Array(24))) {
    const characters = id === "" ? LETTERS : LETTERS_AND_DIGITS;
    id += characters.charAt(byte % characters.length);
  }
  return id;
}
