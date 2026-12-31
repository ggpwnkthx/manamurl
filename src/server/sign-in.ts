import { createHash } from "node:crypto";
import type { Clock } from "../shared/clock";
import type { IdSource } from "../shared/id-source";
import { failure, type Outcome, success } from "../shared/outcome";

export const CODE_LIFETIME_MS = 600000; // CMP-14
export const EXCHANGES_PER_MINUTE = 10; // API-58
const EXCHANGE_WINDOW_MS = 60000;

function hashCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

export class SignInCodes {
  private readonly clock: Clock;
  private readonly ids: IdSource;
  private readonly issued = new Map<string, number>();
  private readonly tries = new Map<string, number[]>();

  constructor(clock: Clock, ids: IdSource) {
    this.clock = clock;
    this.ids = ids;
  }

  issue(): string {
    const code = Buffer.from(this.ids.randomBytes(18)).toString("base64url");
    this.issued.set(hashCode(code), this.clock.now());
    return code;
  }

  exchange(code: string, sourceAddress: string): Outcome<true, "code-not-valid" | "rate-limit"> {
    const now = this.clock.now();
    const attempts = this.recentTries(sourceAddress, now);
    attempts.push(now);
    this.tries.set(sourceAddress, attempts);
    if (attempts.length > EXCHANGES_PER_MINUTE) {
      return failure(
        "rate-limit",
        "The source address sent too many code exchanges in one minute.",
      );
    }

    const hash = hashCode(code);
    const issuedAt = this.issued.get(hash);
    if (issuedAt === undefined) {
      return failure("code-not-valid", "The sign-in code is not valid.");
    }
    this.issued.delete(hash);
    if (now - issuedAt >= CODE_LIFETIME_MS) {
      return failure("code-not-valid", "The sign-in code is too old.");
    }
    return success(true);
  }

  retryAfterSeconds(sourceAddress: string): number {
    const now = this.clock.now();
    const attempts = this.recentTries(sourceAddress, now);
    const oldest = attempts[0];
    if (oldest === undefined) {
      return 0;
    }
    const remaining = oldest + EXCHANGE_WINDOW_MS - now;
    return Math.max(0, Math.ceil(remaining / 1000));
  }

  private recentTries(sourceAddress: string, now: number): number[] {
    const recent = (this.tries.get(sourceAddress) ?? []).filter(
      (at) => now - at < EXCHANGE_WINDOW_MS,
    );
    if (recent.length === 0) {
      this.tries.delete(sourceAddress);
    } else {
      this.tries.set(sourceAddress, recent);
    }
    return recent;
  }
}
