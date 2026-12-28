export interface IdSource {
  randomId(length: number): string;
  randomBytes(count: number): Uint8Array;
}

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const BYTE_LIMIT = 252;

function randomBytes(count: number): Uint8Array {
  const bytes = new Uint8Array(count);
  crypto.getRandomValues(bytes);
  return bytes;
}

function randomId(length: number): string {
  const characters: string[] = [];
  while (characters.length < length) {
    const bytes = randomBytes(Math.max(length - characters.length, 1));
    for (const byte of bytes) {
      if (byte >= BYTE_LIMIT) {
        continue;
      }
      characters.push(ALPHABET.charAt(byte % ALPHABET.length));
      if (characters.length === length) {
        break;
      }
    }
  }
  return characters.join("");
}

export const systemIdSource: IdSource = {
  randomId,
  randomBytes,
};
