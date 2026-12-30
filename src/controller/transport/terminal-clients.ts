import { z } from "zod";
import { assertNever } from "../../shared/bug";
import type { Frame } from "../../shared/link/frames";
import { type HelloAnswer, terminalDetailsSchema } from "../../shared/link/schemas";
import { failure, type Outcome, success } from "../../shared/outcome";
import { TerminalAttachment } from "./terminal-attachment";
import type { WorkspaceLink } from "./workspace-link";

export type TerminalClient = {
  onScreen(screen: string, cols: number, rows: number): void;
  onOutput(bytes: Uint8Array): void;
  onLinkClosed(): void;
  onTerminalEnded(): void;
};

export type TerminalConnection = {
  input(bytes: Uint8Array): void;
  detach(): Promise<void>;
};

type Entry = {
  readonly terminal: string;
  readonly generation: number | undefined;
  readonly client: TerminalClient;
  readonly attachment: TerminalAttachment | undefined;
  detached: boolean;
  endedNotified: boolean;
};

const terminalListSchema = z.array(terminalDetailsSchema);

function attachmentChannel(attachment: TerminalAttachment): number | undefined {
  const raw = attachment as unknown as { channel?: unknown };
  return typeof raw.channel === "number" ? raw.channel : undefined;
}

function terminalListOf(
  hello: HelloAnswer | undefined,
): z.infer<typeof terminalListSchema> | undefined {
  if (hello === undefined) {
    return undefined;
  }
  const parsed = terminalListSchema.safeParse(hello.terminals);
  return parsed.success ? parsed.data : undefined;
}

export class TerminalClients {
  private entries: Entry[] = [];

  add(terminal: string, client: TerminalClient): () => void {
    const entry: Entry = {
      terminal,
      generation: undefined,
      client,
      attachment: undefined,
      detached: false,
      endedNotified: false,
    };
    this.entries.push(entry);
    return () => {
      this.removeEntry(entry);
    };
  }

  follow(link: WorkspaceLink): () => void {
    return link.onStatusChange((status) => {
      if (status.state === "closed") {
        this.linkClosed();
        return;
      }
      if (status.state !== "open") {
        return;
      }
      const listed = terminalListOf(status.hello);
      for (const entry of [...this.entries]) {
        if (entry.generation === undefined || entry.detached) {
          continue;
        }
        if (
          listed !== undefined &&
          !listed.some(
            (item) => item.terminal === entry.terminal && item.generation === entry.generation,
          )
        ) {
          this.removeEntry(entry);
          if (!entry.endedNotified) {
            entry.endedNotified = true;
            try {
              entry.client.onTerminalEnded();
            } catch (error) {
              void error;
            }
          }
          continue;
        }
        if (entry.attachment !== undefined) {
          void entry.attachment.attach();
        }
      }
    });
  }

  linkClosed(): void {
    const entries = this.entries;
    this.entries = [];
    for (const entry of entries) {
      entry.detached = true;
      if (entry.attachment !== undefined) {
        void entry.attachment.detach();
      }
      try {
        entry.client.onLinkClosed();
      } catch (error) {
        void error;
      }
    }
  }

  sessionEnded(): void {}

  attach(
    link: WorkspaceLink,
    terminal: { id: string; generation: number },
    client: TerminalClient,
  ): Promise<Outcome<TerminalConnection, string>> {
    const attachment = new TerminalAttachment(link, terminal, client);
    const entry: Entry = {
      terminal: terminal.id,
      generation: terminal.generation,
      client,
      attachment,
      detached: false,
      endedNotified: false,
    };
    return attachment.attach().then((result) => {
      switch (result.kind) {
        case "success": {
          this.entries.push(entry);
          return success<TerminalConnection>({
            input: (bytes: Uint8Array): void => {
              if (entry.detached) {
                return;
              }
              const channel = attachmentChannel(attachment);
              if (channel === undefined) {
                return;
              }
              link.sendData({ kind: 2, channel, payload: bytes });
            },
            detach: async (): Promise<void> => {
              if (entry.detached) {
                return;
              }
              entry.detached = true;
              this.removeEntry(entry);
              await attachment.detach();
            },
          });
        }
        case "failure":
          return failure(result.reason, result.message);
        case "unknown":
          return result;
        default:
          return assertNever(result);
      }
    });
  }

  onData(frame: Frame): void {
    void frame;
  }

  private removeEntry(entry: Entry): void {
    const index = this.entries.indexOf(entry);
    if (index !== -1) {
      this.entries.splice(index, 1);
    }
  }
}
