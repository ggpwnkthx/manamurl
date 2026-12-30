import { assertNever, Bug } from "../../shared/bug";
import type { Frame } from "../../shared/link/frames";
import { termAttachAnswerSchema } from "../../shared/link/schemas";
import { failure, type Outcome, success } from "../../shared/outcome";
import type { WorkspaceLink } from "./workspace-link";

export type TerminalClient = {
  onScreen(screen: string, cols: number, rows: number): void;
  onOutput(bytes: Uint8Array): void;
  onLinkClosed(): void;
};

export type TerminalConnection = {
  input(bytes: Uint8Array): void;
  detach(): Promise<void>;
};

type Entry = {
  readonly terminal: string;
  readonly client: TerminalClient;
};

type Attachment = {
  readonly channel: number;
  readonly terminal: string;
  readonly client: TerminalClient;
  readonly link: WorkspaceLink;
  readonly removeClient: () => void;
  ready: boolean;
  delivering: boolean;
  readonly queued: Uint8Array[];
  detaching: boolean;
};

export class TerminalClients {
  private entries: Entry[] = [];
  private attachments = new Map<number, Attachment>();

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
    this.attachments.clear();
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

  sessionEnded(): void {
    this.attachments.clear();
  }

  attach(
    link: WorkspaceLink,
    terminal: string,
    client: TerminalClient,
  ): Promise<Outcome<TerminalConnection, string>> {
    const channel = this.lowestFreeChannel();
    const removeClient = this.add(terminal, client);
    const attachment: Attachment = {
      channel,
      terminal,
      client,
      link,
      removeClient,
      ready: false,
      delivering: false,
      queued: [],
      detaching: false,
    };
    this.attachments.set(channel, attachment);
    return link.request("term.attach", { terminal, channel }).then((result) => {
      switch (result.kind) {
        case "success": {
          const parsed = termAttachAnswerSchema.safeParse(result.value);
          if (!parsed.success) {
            this.removeAttachment(attachment);
            throw new Bug("the term.attach answer does not have the fields of its operation");
          }
          if (this.attachments.get(channel) !== attachment) {
            return failure("connection_lost", "the link is not open");
          }
          attachment.ready = true;
          attachment.delivering = true;
          try {
            client.onScreen(parsed.data.screen, parsed.data.cols, parsed.data.rows);
            this.drain(attachment);
          } finally {
            attachment.delivering = false;
          }
          const connection: TerminalConnection = {
            input: (bytes) => {
              if (this.attachments.get(channel) !== attachment) {
                return;
              }
              link.sendData({ kind: 2, channel, payload: bytes });
            },
            detach: async () => {
              if (attachment.detaching) {
                return;
              }
              attachment.detaching = true;
              await link.request("term.detach", { terminal, channel });
              this.removeAttachment(attachment);
            },
          };
          return success(connection);
        }
        case "failure":
          this.removeAttachment(attachment);
          return failure(result.reason, result.message);
        case "unknown":
          this.removeAttachment(attachment);
          return failure(result.cause, result.message);
        default:
          return assertNever(result);
      }
    });
  }

  onData(frame: Frame): void {
    if (frame.kind !== 1) {
      return;
    }
    const attachment = this.attachments.get(frame.channel);
    if (attachment === undefined) {
      return;
    }
    if (!attachment.ready || attachment.delivering) {
      attachment.queued.push(frame.payload);
      return;
    }
    attachment.client.onOutput(frame.payload);
  }

  private drain(attachment: Attachment): void {
    while (attachment.queued.length > 0) {
      const bytes = attachment.queued.shift();
      if (bytes !== undefined) {
        attachment.client.onOutput(bytes);
      }
    }
  }

  private lowestFreeChannel(): number {
    let channel = 1;
    while (this.attachments.has(channel)) {
      channel += 1;
    }
    return channel;
  }

  private removeAttachment(attachment: Attachment): void {
    if (this.attachments.get(attachment.channel) === attachment) {
      this.attachments.delete(attachment.channel);
    }
    attachment.removeClient();
  }
}
