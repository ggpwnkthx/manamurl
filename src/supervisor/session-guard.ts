import { type Found, failure, type Outcome, success } from "../shared/outcome";

export type SessionRefusal = "old_generation" | "already_attached" | "absent";

export class SessionGuard {
  private readonly present: (terminal: string) => Found<number>;
  private readonly attached = new Map<string, Set<number>>();

  constructor(present: (terminal: string) => Found<number>) {
    this.present = present;
  }

  attach(terminal: string, generation: number, channel: number): Outcome<true, SessionRefusal> {
    const checked = this.check(terminal, generation);
    if (checked.kind !== "success") {
      return checked;
    }
    const channels = this.attached.get(terminal);
    if (channels?.has(channel) === true) {
      return failure("already_attached", `already_attached: ${terminal}`);
    }
    if (channels === undefined) {
      this.attached.set(terminal, new Set([channel]));
    } else {
      channels.add(channel);
    }
    return success(true);
  }

  detach(terminal: string, generation: number): Outcome<true, SessionRefusal> {
    const checked = this.check(terminal, generation);
    if (checked.kind !== "success") {
      return checked;
    }
    this.attached.delete(terminal);
    return success(true);
  }

  check(terminal: string, generation: number): Outcome<true, SessionRefusal> {
    const current = this.present(terminal);
    if (!current.found) {
      return failure("absent", `absent: ${terminal}`);
    }
    if (current.item !== generation) {
      return failure("old_generation", `old_generation: ${terminal}`);
    }
    return success(true);
  }
}
