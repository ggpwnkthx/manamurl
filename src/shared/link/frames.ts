import { Bug } from "../bug";
import { failure, type Outcome, success } from "../outcome";

export type Frame = {
  kind: 0 | 1 | 2 | 3 | 4 | 5;
  channel: number;
  payload: Uint8Array;
};

export const MAX_FRAME_BYTES = 33_554_432; // TRN-38, TRN-39

export function encodeFrame(frame: Frame): Outcome<Uint8Array, "too_large"> {
  const length = frame.payload.length + 5;
  if (length > MAX_FRAME_BYTES) {
    return failure("too_large", "the frame is larger than 32 MiB");
  }

  const bytes = new Uint8Array(4 + length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, length);
  bytes[4] = frame.kind;
  view.setUint32(5, frame.channel);
  bytes.set(frame.payload, 9);
  return success(bytes);
}

type FrameFailure = "bad_length" | "bad_kind" | "bad_json";

export class FrameReader {
  private readonly chunks: Uint8Array[] = [];
  private byteCount = 0;
  private failed: Outcome<never, FrameFailure> | null = null;

  push(bytes: Uint8Array): Outcome<Frame[], FrameFailure> {
    if (this.failed !== null) {
      return this.failed;
    }
    if (bytes.length > 0) {
      this.chunks.push(bytes);
      this.byteCount += bytes.length;
    }

    const frames: Frame[] = [];
    while (this.byteCount >= 4) {
      const lengthBytes = this.peek(4);
      const length = new DataView(lengthBytes.buffer).getUint32(0);
      if (length < 5 || length > MAX_FRAME_BYTES) {
        return this.fail("bad_length", "the frame length is not valid");
      }
      if (this.byteCount < 5) {
        break;
      }
      const kind = this.peek(5)[4];
      if (kind === undefined || kind > 5) {
        return this.fail("bad_kind", "the frame kind is not valid");
      }
      if (this.byteCount < 9) {
        break;
      }
      const frameLength = 4 + length;
      if (this.byteCount < frameLength) {
        break;
      }

      const frameBytes = this.consume(frameLength);
      const frameView = new DataView(
        frameBytes.buffer,
        frameBytes.byteOffset,
        frameBytes.byteLength,
      );
      const channel = frameView.getUint32(5);
      const payload = frameBytes.slice(9);
      if (kind === 0 && !isJsonPayload(payload)) {
        return this.fail("bad_json", "the frame message is not valid JSON");
      }
      frames.push({ kind: kind as Frame["kind"], channel, payload });
    }
    return success(frames);
  }

  private fail(reason: FrameFailure, message: string): Outcome<never, FrameFailure> {
    const result: Outcome<never, FrameFailure> = failure(reason, message);
    this.failed = result;
    this.chunks.length = 0;
    this.byteCount = 0;
    return result;
  }

  private peek(count: number): Uint8Array {
    const result = new Uint8Array(count);
    let written = 0;
    for (const chunk of this.chunks) {
      const take = Math.min(chunk.length, count - written);
      result.set(chunk.subarray(0, take), written);
      written += take;
      if (written === count) {
        break;
      }
    }
    return result;
  }

  private consume(count: number): Uint8Array {
    const result = new Uint8Array(count);
    let written = 0;
    while (written < count) {
      const chunk = this.chunks[0];
      if (chunk === undefined) {
        throw new Bug("frame reader has fewer bytes than expected");
      }
      const take = Math.min(chunk.length, count - written);
      result.set(chunk.subarray(0, take), written);
      written += take;
      if (take === chunk.length) {
        this.chunks.shift();
      } else {
        this.chunks[0] = chunk.subarray(take);
      }
    }
    this.byteCount -= count;
    return result;
  }
}

function isJsonPayload(payload: Uint8Array): boolean {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(payload);
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}
