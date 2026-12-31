const PASTE_START = "\x1b[200~";
const PASTE_END = "\x1b[201~";
const MAX_SHOWN_TEXT = 1000;

export class InputField {
  private text = "";
  private pending = "";
  private pasting = false;
  private pasted = false;
  private readonly decoder = new TextDecoder();

  feed(bytes: Uint8Array): { submitted: string[]; interrupted: boolean } {
    const submitted: string[] = [];
    let interrupted = false;
    this.pending += this.decoder.decode(bytes, { stream: true });
    while (this.pending.length > 0) {
      if (this.pending.startsWith(PASTE_START)) {
        this.pasting = true;
        this.pending = this.pending.slice(PASTE_START.length);
        continue;
      }
      if (this.pending.startsWith(PASTE_END)) {
        this.pasting = false;
        this.pasted = true;
        this.pending = this.pending.slice(PASTE_END.length);
        continue;
      }
      if (!this.pasting && PASTE_START.startsWith(this.pending)) {
        break;
      }
      if (PASTE_END.startsWith(this.pending)) {
        break;
      }
      const char = this.pending.slice(0, 1);
      this.pending = this.pending.slice(1);
      if (char === "\x03") {
        this.text = "";
        this.pasting = false;
        this.pasted = false;
        this.pending = "";
        interrupted = true;
        continue;
      }
      if (!this.pasting && (char === "\r" || char === "\n")) {
        if (this.pasted) {
          submitted.push(this.text);
          this.text = "";
          this.pasted = false;
          continue;
        }
        if (this.text.length === 0) {
          continue;
        }
        if (this.text.endsWith("\n")) {
          const value = this.text.slice(0, -1);
          this.text = "";
          if (value.length > 0) {
            submitted.push(value);
          }
          continue;
        }
        this.text += "\n";
        continue;
      }
      if (char === "\x7f" || char === "\b") {
        this.text = this.text.slice(0, -1);
        continue;
      }
      this.text += char;
    }
    return { submitted, interrupted };
  }

  show(): string {
    const shown =
      this.text.length > MAX_SHOWN_TEXT ? `[Pasted ${this.text.length} characters]` : this.text;
    return `scripted> \x1b]133;B\x07${shown}`;
  }
}
