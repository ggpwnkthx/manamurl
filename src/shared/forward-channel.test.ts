import { describe, expect, test } from "bun:test";
import { type ForwardChannel, type ForwardSocket, ForwardTable } from "./forward-channel";
import type { Frame } from "./link/frames";

type TestSocket = ForwardSocket & {
  readonly writes: Uint8Array[];
  endCalls: number;
  resetCalls: number;
};

function makeSocket(): TestSocket {
  const writes: Uint8Array[] = [];
  const socket: TestSocket = {
    writes,
    endCalls: 0,
    resetCalls: 0,
    write(data: Uint8Array): boolean {
      writes.push(data);
      return true;
    },
    end(): void {
      socket.endCalls += 1;
    },
    reset(): void {
      socket.resetCalls += 1;
    },
    pause(): void {},
    resume(): void {},
  };
  return socket;
}

function openChannel(table: ForwardTable, channel: number, socket: ForwardSocket): ForwardChannel {
  const reservation = table.reserve(channel);
  expect(reservation).toEqual({ kind: "success", value: true });
  return table.open(channel, socket);
}

describe("forward channel", () => {
  test("TRN-44: the end of one direction keeps the other direction open", () => {
    const sent: Frame[] = [];
    const table = new ForwardTable((frame) => sent.push(frame));
    const socket = makeSocket();
    const channel = openChannel(table, 5, socket);

    table.receive({ kind: 4, channel: 5, payload: new Uint8Array() });
    expect(socket.endCalls).toBe(1);
    expect(socket.resetCalls).toBe(0);
    expect(channel.isClosed()).toBe(false);

    const data = new Uint8Array(100_000);
    for (let i = 0; i < data.length; i += 1) {
      data[i] = i % 251;
    }
    channel.fromSocket(data);

    expect(sent.length).toBe(4);
    let total = 0;
    for (const frame of sent) {
      expect(frame.kind).toBe(3);
      expect(frame.channel).toBe(5);
      expect(frame.payload.length).toBeLessThanOrEqual(32768);
      total += frame.payload.length;
    }
    expect(total).toBe(100_000);

    channel.socketEnded();
    expect(channel.isClosed()).toBe(true);
  });

  test("TRN-45: a break at one end resets the socket of the other end", () => {
    const sent: Frame[] = [];
    const firstTable = new ForwardTable((frame) => sent.push(frame));
    const firstChannel = openChannel(firstTable, 9, makeSocket());

    firstChannel.socketBroke();
    expect(sent.length).toBe(1);
    expect(sent[0]?.kind).toBe(4);
    expect(sent[0]?.channel).toBe(9);
    expect(sent[0]?.payload.length).toBe(1);
    expect(sent[0]?.payload[0]).toBe(1);

    const secondTable = new ForwardTable(() => {});
    const secondSocket = makeSocket();
    openChannel(secondTable, 9, secondSocket);
    secondTable.receive(sent[0] as Frame);

    expect(secondSocket.resetCalls).toBe(1);
    expect(secondSocket.endCalls).toBe(0);
  });

  test("TRN-44: a channel is free after its two directions ended", () => {
    const table = new ForwardTable(() => {});
    const socket = makeSocket();
    const channel = openChannel(table, 1, socket);

    expect(table.reserve(1)).toEqual({
      kind: "failure",
      reason: "in_use",
      message: "The channel is in use.",
    });

    table.receive({ kind: 4, channel: 1, payload: new Uint8Array() });
    channel.socketEnded();

    expect(table.reserve(1)).toEqual({ kind: "success", value: true });
  });

  test("TRN-45: the end of a link resets each socket", () => {
    const sent: Frame[] = [];
    const table = new ForwardTable((frame) => sent.push(frame));
    const firstSocket = makeSocket();
    const secondSocket = makeSocket();
    openChannel(table, 1, firstSocket);
    openChannel(table, 2, secondSocket);

    table.closeAll();

    expect(firstSocket.resetCalls).toBe(1);
    expect(secondSocket.resetCalls).toBe(1);
    expect(sent.length).toBe(0);
  });
});
