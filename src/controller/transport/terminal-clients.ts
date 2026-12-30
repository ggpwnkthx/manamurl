export type TerminalClient = {
  onScreen(screen: string, cols: number, rows: number): void;
  onOutput(bytes: Uint8Array): void;
  onLinkClosed(): void;
};

type Entry = {
  readonly terminal: string;
  readonly client: TerminalClient;
};

export class TerminalClients {
  private entries: Entry[] = [];

  add(terminal: string, client: TerminalClient): () => void {
    const entry: Entry = { terminal, client };
    this.entries.push(entry);
    return () => {
      const index = this.entries.indexOf(entry);
      if (index !== -1) {
        this.entries.splice(index, 1);
      }
    };
  }

  linkClosed(): void {
    const entries = this.entries;
    this.entries = [];
    for (const entry of entries) {
      try {
        entry.client.onLinkClosed();
      } catch (error) {
        void error;
      }
    }
  }
}
