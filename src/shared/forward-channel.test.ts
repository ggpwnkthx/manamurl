import { describe, expect, test } from "bun:test";
import { type ForwardChannel, type ForwardSocket, ForwardTable } from "./forward-channel";
import type { Frame } from "./link/frames";

type TestSocket = ForwardSocket & {
  readonly writes: Uint8Array[];
  endCalls: number;
  resetCalls: number;
  pauseCalls: number;
  resumeCalls: number;
};

function makeSocket(): TestSocket {
  const writes: Uint8Array[] = [];
  const socket: TestSocket = {
    writes,
    endCalls: 0,
    resetCalls: 0,
    pauseCalls: 0,
    resumeCalls: 0,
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
    pause(): void {
      socket.pauseCalls += 1;
    },
    resume(): void {
      socket.resumeCalls += 1;
    },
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

  test("TRN-47: a channel that nobody reads leaves the others free", () => {
    const sent: Frame[] = [];
    const table = new ForwardTable((frame) => sent.push(frame));
    table.setConfirms(true);
    const firstSocket = makeSocket();
    const firstChannel = openChannel(table, 1, firstSocket);

    const piece = new Uint8Array(65536);
    const pieces = (50 * 1024 * 1024) / piece.length;
    for (let index = 0; index < pieces; index += 1) {
      firstChannel.fromSocket(piece);
    }
    expect(firstSocket.pauseCalls).toBe(1);

    const secondSocket = makeSocket();
    const secondChannel = openChannel(table, 2, secondSocket);
    sent.length = 0;
    secondChannel.fromSocket(new Uint8Array(1024));
    expect(sent.length).toBe(1);
    expect(sent[0]?.kind).toBe(3);
    expect(sent[0]?.channel).toBe(2);
    expect(sent[0]?.payload.length).toBe(1024);
  });

  test("TRN-48: more than 4 MiB for one socket break only its connection", () => {
    const sent: Frame[] = [];
    const table = new ForwardTable((frame) => sent.push(frame));
    table.setConfirms(true);

    let written = 0;
    let resetCalls = 0;
    const firstSocket: ForwardSocket = {
      write(data: Uint8Array): boolean {
        written += data.length;
        return true;
      },
      waiting(): number {
        return written;
      },
      end(): void {},
      reset(): void {
        resetCalls += 1;
      },
      pause(): void {},
      resume(): void {},
    };
    const firstChannel = openChannel(table, 1, firstSocket);

    const frameBytes = 32768;
    const frameCount = (5 * 1024 * 1024) / frameBytes;
    for (let index = 0; index < frameCount; index += 1) {
      table.receive({ kind: 3, channel: 1, payload: new Uint8Array(frameBytes) });
    }
    expect(firstChannel.isClosed()).toBe(true);
    expect(resetCalls).toBe(1);
    const firstFrames = sent.filter((frame) => frame.channel === 1);
    const last = firstFrames[firstFrames.length - 1];
    expect(last?.kind).toBe(4);
    expect(last?.payload).toEqual(new Uint8Array([1]));

    const secondSocket = makeSocket();
    openChannel(table, 2, secondSocket);
    table.receive({ kind: 3, channel: 2, payload: new TextEncoder().encode("abc") });
    expect(secondSocket.writes.length).toBe(1);
    expect(new TextDecoder().decode(secondSocket.writes[0])).toBe("abc");
  });

  test("TRN-46: a confirmation of too many bytes breaks the connection", () => {
    const sent: Frame[] = [];
    const table = new ForwardTable((frame) => sent.push(frame));
    table.setConfirms(true);
    const socket = makeSocket();
    const channel = openChannel(table, 1, socket);

    channel.fromSocket(new Uint8Array(1000));
    const payload = new Uint8Array(4);
    new DataView(payload.buffer).setUint32(0, 1001);
    table.receive({ kind: 5, channel: 1, payload });
    expect(socket.resetCalls).toBe(1);
  });
});
