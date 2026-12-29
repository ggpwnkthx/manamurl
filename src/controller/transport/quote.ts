const SAFE_WORD = /^[A-Za-z0-9_@%+=:,./-]+$/;

export function quoteWord(word: string): string {
  if (SAFE_WORD.test(word)) {
    return word;
  }
  return `'${word.replaceAll("'", "'\\''")}'`;
}

export function quoteCommand(argv: readonly string[]): string {
  return argv.map(quoteWord).join(" ");
}
