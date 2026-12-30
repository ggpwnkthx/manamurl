import { describe, expect, test } from "bun:test";
import { encodeFrame, type Frame, FrameReader } from "./frames";

const textEncoder = new TextEncoder();

function expectFrames(actual: Frame[], expected: Frame[]): void {
  expect(actual.length).toBe(expected.length);
  for (let index = 0; index < expected.length; index += 1) {
    const actualFrame = actual[index];
    const expectedFrame = expected[index];
    expect(actualFrame?.kind).toBe(expectedFrame?.kind);
    expect(actualFrame?.channel).toBe(expectedFrame?.channel);
    expect(Array.from(actualFrame?.payload ?? [])).toEqual(
      Array.from(expectedFrame?.payload ?? []),
    );
  }
}

function encoded(frame: Frame): Uint8Array {
  const result = encodeFrame(frame);
  if (result.kind !== "success") {
    throw new Error(`encodeFrame failed: ${result.kind === "failure" ? result.message : ""}`);
  }
  return result.value;
}

function nextRandom(seed: { value: number }): number {
  seed.value = (seed.value + 0x6d2b79f5) | 0;
  let value = seed.value;
  value = Math.imul(value ^ (value >>> 15), value | 1);
  value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
  return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
}

describe("frames", () => {
  test("TRN-58: the example of the specification has its exact bytes", () => {
    const result = encodeFrame({
      kind: 1,
      channel: 3,
      payload: textEncoder.encode("ok"),
    });
    expect(result).toEqual({
      kind: "success",
      value: new Uint8Array([0x00, 0x00, 0x00, 0x07, 0x01, 0x00, 0x00, 0x00, 0x03, 0x6f, 0x6b]),
    });

    const highChannel = 0x80000000;
    const frame: Frame = { kind: 1, channel: highChannel, payload: textEncoder.encode("x") };
    const reader = new FrameReader();
    const read = reader.push(encoded(frame));
    expect(read.kind).toBe("success");
    if (read.kind === "success") {
      expect(read.value).toHaveLength(1);
      expect(read.value[0]?.channel).toBe(highChannel);
    }
  });

  test("TRN-37: cuts at each position give the same frames", () => {
    const seed = { value: 0x12345678 };
    const frames: Frame[] = [];
    for (let index = 0; index < 20; index += 1) {
      const kind = (index % 6) as Frame["kind"];
      const payloadLength = 1 + Math.floor(nextRandom(seed) * 20);
      let payload = new Uint8Array(payloadLength);
      if (kind === 0) {
        payload = textEncoder.encode(JSON.stringify({ index, value: "frame" }));
      } else {
        for (let byte = 0; byte < payloadLength; byte += 1) {
          payload[byte] = Math.floor(nextRandom(seed) * 256);
        }
      }
      frames.push({
        kind,
        channel: index === 0 ? 0 : Math.floor(nextRandom(seed) * 0xffffffff),
        payload,
      });
    }
    const stream = new Uint8Array(
      frames.reduce((total, frame) => total + encoded(frame).length, 0),
    );
    let offset = 0;
    for (const frame of frames) {
      const bytes = encoded(frame);
      stream.set(bytes, offset);
      offset += bytes.length;
    }

    const byteReader = new FrameReader();
    const byteFrames: Frame[] = [];
    for (const byte of stream) {
      const result = byteReader.push(new Uint8Array([byte]));
      expect(result.kind).toBe("success");
      if (result.kind === "success") {
        byteFrames.push(...result.value);
      }
    }
    expectFrames(byteFrames, frames);

    const randomReader = new FrameReader();
    const randomFrames: Frame[] = [];
    const cuts = new Set<number>();
    while (cuts.size < 199) {
      cuts.add(1 + Math.floor(nextRandom(seed) * (stream.length - 1)));
    }
    const positions = [0, ...[...cuts].sort((left, right) => left - right), stream.length];
    for (let index = 1; index < positions.length; index += 1) {
      const start = positions[index - 1] ?? 0;
      const end = positions[index] ?? stream.length;
      if (end <= start) {
        continue;
      }
      const result = randomReader.push(stream.slice(start, end));
      expect(result.kind).toBe("success");
      if (result.kind === "success") {
        randomFrames.push(...result.value);
      }
    }
    expectFrames(randomFrames, frames);
  });

  test("TRN-38: a frame above 32 MiB is refused before a write", () => {
    const atLimit = encodeFrame({
      kind: 3,
      channel: 1,
      payload: new Uint8Array(33554427),
    });
    expect(atLimit.kind).toBe("success");

    const tooLarge = encodeFrame({
      kind: 3,
      channel: 1,
      payload: new Uint8Array(33554428),
    });
    expect(tooLarge.kind).toBe("failure");
    if (tooLarge.kind === "failure") {
      expect(tooLarge.reason).toBe("too_large");
      expect(tooLarge.message).toBe("the frame is larger than 32 MiB");
    }
  });

  test("TRN-39: a false length is refused immediately", () => {
    const header = (length: number): Uint8Array => {
      const bytes = new Uint8Array(4);
      new DataView(bytes.buffer).setUint32(0, length);
      return bytes;
    };

    for (const length of [4, 33554433]) {
      const result = new FrameReader().push(header(length));
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("bad_length");
        expect(result.message).toBe("the frame length is not valid");
      }
    }

    for (const length of [5, 33554432]) {
      const result = new FrameReader().push(header(length));
      expect(result.kind).toBe("success");
      if (result.kind === "success") {
        expect(result.value).toEqual([]);
      }
    }

    const badKindBytes = new Uint8Array(9);
    const view = new DataView(badKindBytes.buffer);
    view.setUint32(0, 5);
    badKindBytes[4] = 6;
    const badKind = new FrameReader().push(badKindBytes);
    expect(badKind.kind).toBe("failure");
    if (badKind.kind === "failure") {
      expect(badKind.reason).toBe("bad_kind");
      expect(badKind.message).toBe("the frame kind is not valid");
    }
  });

  test("TRN-60: a damaged message is refused", () => {
    for (const payload of [textEncoder.encode("{"), new Uint8Array([0xff])]) {
      const reader = new FrameReader();
      const damaged = encodeFrame({ kind: 0, channel: 0, payload });
      expect(damaged.kind).toBe("success");
      if (damaged.kind !== "success") {
        continue;
      }
      const result = reader.push(damaged.value);
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("bad_json");
        expect(result.message).toBe("the frame message is not valid JSON");
      }

      const later = encodeFrame({
        kind: 0,
        channel: 0,
        payload: textEncoder.encode('{"ok":true}'),
      });
      expect(later.kind).toBe("success");
      if (later.kind === "success") {
        const after = reader.push(later.value);
        expect(after.kind).toBe("failure");
        if (after.kind === "failure") {
          expect(after.reason).toBe("bad_json");
        }
      }
    }
  });
});
