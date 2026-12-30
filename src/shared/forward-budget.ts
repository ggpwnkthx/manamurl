import { Bug } from "./bug";

export const TOTAL_SHARE_BYTES = 1048576; // TRN-46
export const MINIMUM_SHARE_BYTES = 32768; // TRN-46
const BUSY_UNCONFIRMED_BYTES = 16384; // TRN-46

interface ChannelBudget {
  unconfirmed: number;
  queued: number;
}

export class ForwardBudget {
  private readonly channels = new Map<number, ChannelBudget>();

  open(channel: number): void {
    this.channels.set(channel, { unconfirmed: 0, queued: 0 });
  }

  close(channel: number): void {
    this.channels.delete(channel);
  }

  queued(channel: number, bytes: number): void {
    this.get(channel).queued = bytes;
  }

  mayTake(channel: number): number {
    const current = this.get(channel);
    return Math.max(0, this.share() - current.unconfirmed);
  }

  sent(channel: number, bytes: number): void {
    this.get(channel).unconfirmed += bytes;
  }

  confirmed(channel: number, bytes: number): boolean {
    const current = this.get(channel);
    if (bytes > current.unconfirmed) {
      return false;
    }
    current.unconfirmed -= bytes;
    return true;
  }

  private share(): number {
    let busy = 0;
    for (const current of this.channels.values()) {
      if (current.unconfirmed > BUSY_UNCONFIRMED_BYTES) {
        busy += 1;
      }
    }
    const divisor = busy === 0 ? 1 : busy;
    return Math.max(MINIMUM_SHARE_BYTES, Math.floor(TOTAL_SHARE_BYTES / divisor));
  }

  private get(channel: number): ChannelBudget {
    const current = this.channels.get(channel);
    if (current === undefined) {
      throw new Bug(`channel ${channel} is not open`);
    }
    return current;
  }
}
