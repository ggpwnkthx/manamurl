import type { Clock } from "../shared/clock";
import type { IdSource } from "../shared/id-source";

interface TestTimer {
  readonly due: number;
  readonly order: number;
  readonly run: () => void;
  cancelled: boolean;
}

export class TestClock implements Clock {
  private time: number;
  private timers: TestTimer[] = [];
  private nextOrder = 0;

  constructor(start: number) {
    this.time = start;
  }

  now(): number {
    return this.time;
  }

  after(ms: number, run: () => void): () => void {
    const timer: TestTimer = {
      due: this.time + ms,
      order: this.nextOrder,
      run,
      cancelled: false,
    };
    this.nextOrder += 1;
    this.timers.push(timer);
    return () => {
      timer.cancelled = true;
    };
  }

  advance(ms: number): void {
    const target = this.time + ms;
    let next = this.takeNextDue(target);
    while (next !== undefined) {
      this.time = next.due;
      next.run();
      next = this.takeNextDue(target);
    }
    this.time = target;
  }

  private takeNextDue(target: number): TestTimer | undefined {
    let selectedIndex = -1;
    let selected: TestTimer | undefined;
    for (let index = 0; index < this.timers.length; index++) {
      const timer = this.timers[index];
      if (timer === undefined || timer.cancelled || timer.due > target) {
        continue;
      }
      if (
        selected === undefined ||
        timer.due < selected.due ||
        (timer.due === selected.due && timer.order < selected.order)
      ) {
        selected = timer;
        selectedIndex = index;
      }
    }
    if (selectedIndex >= 0) {
      this.timers.splice(selectedIndex, 1);
    }
    return selected;
  }
}

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

export class SequenceIdSource implements IdSource {
  private nextValue = 0;

  randomId(length: number): string {
    let value = this.nextValue;
    this.nextValue += 1;
    let text = "";
    for (let index = 0; index < length; index++) {
      text = ALPHABET.charAt(value % ALPHABET.length) + text;
      value = Math.floor(value / ALPHABET.length);
    }
    return text;
  }

  randomBytes(count: number): Uint8Array {
    const bytes = new Uint8Array(count);
    for (let index = 0; index < count; index++) {
      bytes[index] = index;
    }
    return bytes;
  }
}
