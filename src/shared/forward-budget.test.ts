import { describe, expect, test } from "bun:test";
import { ForwardBudget } from "./forward-budget";

const QUEUED_BYTES = 10 * 1024 * 1024;
const CONFIRM_BYTES = 8192;
const BUSY_BYTES = 16385;

describe("forward budget", () => {
  test("TRN-46: the unconfirmed data of 12 connections stays at 1 MiB or less", () => {
    const budget = new ForwardBudget();
    const channels = Array.from({ length: 12 }, (_, index) => index + 1);
    const unconfirmed = new Map<number, number>();

    for (const channel of channels) {
      budget.open(channel);
      budget.queued(channel, QUEUED_BYTES);
      budget.sent(channel, BUSY_BYTES);
      unconfirmed.set(channel, BUSY_BYTES);
    }

    for (let round = 0; round < 200; round += 1) {
      for (const channel of channels) {
        const take = budget.mayTake(channel);
        expect(take).toBeGreaterThanOrEqual(0);
        budget.sent(channel, take);
        unconfirmed.set(channel, (unconfirmed.get(channel) ?? 0) + take);
        expect(budget.confirmed(channel, CONFIRM_BYTES)).toBe(true);
        unconfirmed.set(channel, (unconfirmed.get(channel) ?? 0) - CONFIRM_BYTES);
      }
      let total = 0;
      for (const value of unconfirmed.values()) {
        total += value;
      }
      expect(total).toBeLessThanOrEqual(1048576);
    }
  });

  test("TRN-46: 40 busy connections can each use 32 KiB", () => {
    const budget = new ForwardBudget();
    for (let channel = 1; channel <= 40; channel += 1) {
      budget.open(channel);
      budget.sent(channel, BUSY_BYTES);
    }

    budget.open(41);
    budget.queued(41, QUEUED_BYTES);
    expect(budget.mayTake(41)).toBe(32768);
  });
});
