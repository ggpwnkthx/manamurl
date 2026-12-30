import { assertNever, Bug } from "../../shared/bug";
import { termAttachAnswerSchema } from "../../shared/link/schemas";
import type { StateChanges } from "../../shared/link/state-event";
import { failure, type Outcome, success } from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import type { TerminalClient } from "./terminal-clients";
import type { WorkspaceLink } from "./workspace-link";

const ATTACH_ERROR_TEXT_LIMIT = 64;
const STALE_ATTACH_TEXT = "the attach is no longer current";

function cleanAttachError(text: string): string {
  return stripControlCharacters(outsideText(text, "service")).slice(0, ATTACH_ERROR_TEXT_LIMIT);
}

export class TerminalAttachment {
  private readonly link: WorkspaceLink;
  private readonly terminal: { id: string; generation: number };
  private readonly client: TerminalClient;
  private removeStateListener: () => void;
  private removeOutputListener: () => void = () => {};
  private channel: number | undefined;
  private attempt = 0;
  private queued: Uint8Array[] = [];
  private waiting = true;
  private ready = false;

  constructor(
    link: WorkspaceLink,
    terminal: { id: string; generation: number },
    client: TerminalClient,
  ) {
    this.link = link;
    this.terminal = terminal;
    this.client = client;
    this.removeStateListener = link.onStateEvent((name, changes) => {
      this.handleStateEvent(name, changes);
    });
  }

  async attach(): Promise<Outcome<true, "refused">> {
    const attempt = this.attempt + 1;
    this.attempt = attempt;
    this.removeOutputListener();
    const channel = this.link.nextTerminalChannel();
    this.channel = channel;
    this.ready = false;
    this.waiting = true;
    this.queued = [];
    const remove = this.link.onTerminalOutput(channel, (bytes) => {
      this.receive(attempt, bytes);
    });
    this.removeOutputListener = remove;
    const result = await this.link.request("term.attach", {
      terminal: this.terminal.id,
      generation: this.terminal.generation,
      channel,
    });
    if (attempt !== this.attempt) {
      return failure("refused", STALE_ATTACH_TEXT);
    }
    switch (result.kind) {
      case "success": {
        const parsed = termAttachAnswerSchema.safeParse(result.value);
        if (!parsed.success) {
          this.dropCurrentListener();
          this.ready = false;
          this.queued = [];
          throw new Bug("the term.attach answer does not have the fields of its operation");
        }
        const queued = this.queued;
        this.queued = [];
        this.client.onScreen(parsed.data.screen, parsed.data.cols, parsed.data.rows);
        this.waiting = false;
        this.ready = true;
        for (const bytes of queued) {
          this.client.onOutput(bytes);
        }
        return success(true);
      }
      case "failure":
        this.dropCurrentListener();
        this.ready = false;
        this.waiting = true;
        this.queued = [];
        return failure("refused", cleanAttachError(result.message));
      case "unknown":
        this.dropCurrentListener();
        this.ready = false;
        this.waiting = true;
        this.queued = [];
        return result;
      default:
        return assertNever(result);
    }
  }

  async detach(): Promise<void> {
    const channel = this.channel;
    this.attempt += 1;
    this.removeOutputListener();
    this.removeOutputListener = () => {};
    this.removeStateListener();
    this.removeStateListener = () => {};
    this.ready = false;
    this.queued = [];
    if (channel === undefined) {
      return;
    }
    await this.link.request("term.detach", {
      terminal: this.terminal.id,
      generation: this.terminal.generation,
      channel,
    });
  }

  isWaiting(): boolean {
    return this.waiting;
  }

  private receive(attempt: number, bytes: Uint8Array): void {
    if (attempt !== this.attempt) {
      return;
    }
    if (!this.ready) {
      if (this.waiting) {
        this.queued.push(bytes.slice());
      }
      return;
    }
    this.client.onOutput(bytes);
  }

  private handleStateEvent(name: string, changes: StateChanges): void {
    if (name !== "terminal.lagged") {
      return;
    }
    if (changes.set.terminal !== this.terminal.id) {
      return;
    }
    if (changes.set.channel !== this.channel) {
      return;
    }
    this.removeOutputListener();
    this.removeOutputListener = () => {};
    this.ready = false;
    this.waiting = true;
    this.queued = [];
    void this.attach();
  }

  private dropCurrentListener(): void {
    this.removeOutputListener();
    this.removeOutputListener = () => {};
  }
}
