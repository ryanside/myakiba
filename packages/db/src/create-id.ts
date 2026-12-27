const CHARACTERS = "abcdefghijklmnopqrstuvwxyz234567";

export function createId(): string {
  let id = "";
  for (const byte of crypto.getRandomValues(new Uint8Array(24))) {
    id += CHARACTERS.charAt(byte % (id === "" ? 16 : 32));
  }
  return id;
}
