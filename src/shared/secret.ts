import { timingSafeEqual } from "node:crypto";
import { failure, type Outcome, success } from "./outcome";

let createSecret: (text: string) => Secret;

export class Secret {
  private readonly text: string;

  private constructor(text: string) {
    this.text = text;
  }

  static {
    createSecret = (text: string): Secret => new Secret(text);
  }

  reveal(): string {
    return this.text;
  }

  equals(other: Secret): boolean {
    const a = Buffer.from(this.text);
    const b = Buffer.from(other.text);
    if (a.length !== b.length) {
      return false;
    }
    return timingSafeEqual(a, b);
  }

  toString(): string {
    return "[secret]";
  }

  toJSON(): string {
    return "[secret]";
  }
}

export function parseSecret(text: string | undefined | null): Outcome<Secret, "empty"> {
  if (text === undefined || text === null || text.length === 0) {
    return failure("empty", "The secret text is empty.");
  }
  return success(createSecret(text));
}
