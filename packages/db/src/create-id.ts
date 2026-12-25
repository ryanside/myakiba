// 32 characters, so a random byte lands on each equally often. The first 16 are letters.
const CHARACTERS = "abcdefghijklmnopqrstuvwxyz234567";

/** A random row id: 24 lowercase letters and digits, a letter first, as every stored id is. */
export function createId(): string {
  let id = "";
  for (const byte of crypto.getRandomValues(new Uint8Array(24))) {
    id += CHARACTERS.charAt(byte % (id === "" ? 16 : 32));
  }
  return id;
}
