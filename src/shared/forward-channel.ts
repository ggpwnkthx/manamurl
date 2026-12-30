import { Bug } from "./bug";
import type { Frame } from "./link/frames";
import { failure, type Outcome, success } from "./outcome";

export interface ForwardSocket {
  write(data: Uint8Array): boolean;
  end(): void;
  reset(): void;
  pause(): void;
  resume(): void;
}

export interface ForwardChannel {
  readonly channel: number;
  fromSocket(data: Uint8Array): void;
  socketEnded(): void;
  socketBroke(): void;
  isClosed(): boolean;
}

const CHUNK_BYTES = 32768;

class OpenChannel implements ForwardChannel {
  readonly channel: number;
  private readonly socket: ForwardSocket;
  private readonly send: (frame: Frame) => void;
  private readonly onClose: (channel: number, current: OpenChannel) => void;
  private localEnded = false;
  private remoteEnded = false;
  private closed = false;

  constructor(
    channel: number,
    socket: ForwardSocket,
    send: (frame: Frame) => void,
    onClose: (channel: number, current: OpenChannel) => void,
  ) {
    this.channel = channel;
    this.socket = socket;
    this.send = send;
    this.onClose = onClose;
  }

  fromSocket(data: Uint8Array): void {
    if (this.closed) {
      return;
    }
    for (let offset = 0; offset < data.length; offset += CHUNK_BYTES) {
      const payload = data.slice(offset, offset + CHUNK_BYTES);
      this.sendFrame(3, payload);
    }
  }

  socketEnded(): void {
    if (this.closed || this.localEnded) {
      return;
    }
    this.localEnded = true;
    this.sendFrame(4, new Uint8Array());
    this.closeIfBothEnded();
  }

  socketBroke(): void {
    if (this.closed) {
      return;
    }
    this.sendFrame(4, new Uint8Array([1]));
    this.close();
  }

  isClosed(): boolean {
    return this.closed;
  }

  receive(frame: Frame): void {
    if (this.closed) {
      return;
    }
    if (frame.kind === 3) {
      this.socket.write(frame.payload);
      return;
    }
    if (frame.kind !== 4) {
      return;
    }
    if (frame.payload.length === 0) {
      if (this.remoteEnded) {
        return;
      }
      this.remoteEnded = true;
      this.socket.end();
      this.closeIfBothEnded();
      return;
    }
    if (frame.payload.length === 1 && frame.payload[0] === 1) {
      this.socket.reset();
      this.close();
    }
  }

  resetAndClose(): void {
    if (this.closed) {
      return;
    }
    this.socket.reset();
    this.close();
  }

  discard(): void {
    if (this.closed) {
      return;
    }
    this.close();
  }

  private sendFrame(kind: Frame["kind"], payload: Uint8Array): void {
    if (this.closed) {
      return;
    }
    this.send({ kind, channel: this.channel, payload });
  }

  private closeIfBothEnded(): void {
    if (this.localEnded && this.remoteEnded) {
      this.close();
    }
  }

  private close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.onClose(this.channel, this);
  }
}

export class ForwardTable {
  private readonly send: (frame: Frame) => void;
  private readonly reserved = new Set<number>();
  private readonly openChannels = new Map<number, OpenChannel>();

  constructor(send: (frame: Frame) => void) {
    this.send = send;
  }

  reserve(channel: number): Outcome<true, "in_use"> {
    if (this.reserved.has(channel) || this.openChannels.has(channel)) {
      return failure("in_use", "The channel is in use.");
    }
    this.reserved.add(channel);
    return success(true);
  }

  release(channel: number): void {
    this.reserved.delete(channel);
    const current = this.openChannels.get(channel);
    if (current !== undefined) {
      this.openChannels.delete(channel);
      current.discard();
    }
  }

  open(channel: number, socket: ForwardSocket): ForwardChannel {
    if (!this.reserved.has(channel)) {
      throw new Bug(`channel ${channel} is not reserved`);
    }
    this.reserved.delete(channel);
    const current = new OpenChannel(channel, socket, this.send, (number, closed) => {
      if (this.openChannels.get(number) === closed) {
        this.openChannels.delete(number);
      }
    });
    this.openChannels.set(channel, current);
    return current;
  }

  receive(frame: Frame): void {
    if (frame.kind !== 3 && frame.kind !== 4) {
      return;
    }
    const current = this.openChannels.get(frame.channel);
    if (current === undefined) {
      return;
    }
    current.receive(frame);
  }

  closeAll(): void {
    const channels = [...this.openChannels.values()];
    this.openChannels.clear();
    for (const current of channels) {
      current.resetAndClose();
    }
    this.reserved.clear();
  }
}
