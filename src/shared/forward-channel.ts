import { Bug } from "./bug";
import { ForwardBudget } from "./forward-budget";
import type { Frame } from "./link/frames";
import { failure, type Outcome, success } from "./outcome";

export const SOCKET_WAIT_LIMIT_BYTES = 4194304; // TRN-48
const CHUNK_BYTES = 32768;
const PAUSE_QUEUE_BYTES = 32768; // TRN-47

export interface ForwardSocket {
  write(data: Uint8Array): boolean;
  waiting?(): number;
  onDrain?(run: () => void): void;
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

class OpenChannel implements ForwardChannel {
  readonly channel: number;
  private readonly socket: ForwardSocket;
  private readonly send: (frame: Frame) => void;
  private readonly budget: ForwardBudget;
  private readonly confirms: () => boolean;
  private readonly onClose: (channel: number, current: OpenChannel) => void;
  private readonly queue: Uint8Array[] = [];
  private queueOffset = 0;
  private queuedBytes = 0;
  private paused = false;
  private localEndRequested = false;
  private localEndSent = false;
  private remoteEnded = false;
  private closed = false;

  constructor(
    channel: number,
    socket: ForwardSocket,
    send: (frame: Frame) => void,
    budget: ForwardBudget,
    confirms: () => boolean,
    onClose: (channel: number, current: OpenChannel) => void,
  ) {
    this.channel = channel;
    this.socket = socket;
    this.send = send;
    this.budget = budget;
    this.confirms = confirms;
    this.onClose = onClose;
  }

  fromSocket(data: Uint8Array): void {
    if (this.closed || data.length === 0) {
      return;
    }
    if (!this.confirms()) {
      for (let offset = 0; offset < data.length; offset += CHUNK_BYTES) {
        const payload = data.slice(offset, offset + CHUNK_BYTES);
        this.sendFrame(3, payload);
      }
      return;
    }
    this.queue.push(data.slice());
    this.queuedBytes += data.length;
    this.budget.queued(this.channel, this.queuedBytes);
    this.flush();
  }

  socketEnded(): void {
    if (this.closed || this.localEndRequested) {
      return;
    }
    this.localEndRequested = true;
    if (this.queuedBytes === 0) {
      this.sendLocalEnd();
    }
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
      this.receiveData(frame.payload);
      return;
    }
    if (frame.kind === 5) {
      this.receiveConfirmation(frame.payload);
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

  private receiveData(payload: Uint8Array): void {
    if (this.confirms()) {
      const waiting = this.socket.waiting?.() ?? 0;
      if (waiting + payload.length > SOCKET_WAIT_LIMIT_BYTES) {
        this.breakConnection();
        return;
      }
    }
    const wrote = this.socket.write(payload);
    if (!this.confirms()) {
      return;
    }
    if (wrote) {
      this.sendConfirmation(payload.length);
      return;
    }
    if (this.socket.onDrain !== undefined) {
      const length = payload.length;
      this.socket.onDrain(() => {
        this.sendConfirmation(length);
      });
      return;
    }
    this.sendConfirmation(payload.length);
  }

  private receiveConfirmation(payload: Uint8Array): void {
    if (!this.confirms() || payload.length !== 4) {
      return;
    }
    const bytes = new DataView(payload.buffer, payload.byteOffset, payload.byteLength).getUint32(0);
    if (!this.budget.confirmed(this.channel, bytes)) {
      this.breakConnection();
      return;
    }
    this.flush();
  }

  private flush(): void {
    while (this.queuedBytes > 0) {
      const take = this.budget.mayTake(this.channel);
      if (take <= 0) {
        break;
      }
      const first = this.queue[0];
      if (first === undefined) {
        throw new Bug("forward channel has no queued bytes");
      }
      const inFirst = first.length - this.queueOffset;
      const length = Math.min(take, CHUNK_BYTES, inFirst);
      const payload = first.slice(this.queueOffset, this.queueOffset + length);
      this.queueOffset += length;
      this.queuedBytes -= length;
      if (this.queueOffset === first.length) {
        this.queue.shift();
        this.queueOffset = 0;
      }
      this.budget.queued(this.channel, this.queuedBytes);
      this.sendFrame(3, payload);
      this.budget.sent(this.channel, length);
    }
    if (this.queuedBytes > PAUSE_QUEUE_BYTES && !this.paused) {
      this.paused = true;
      this.socket.pause();
    }
    if (this.queuedBytes === 0 && this.paused) {
      this.paused = false;
      this.socket.resume();
    }
    if (this.queuedBytes === 0 && this.localEndRequested && !this.localEndSent) {
      this.sendLocalEnd();
    }
  }

  private sendConfirmation(length: number): void {
    if (this.closed || !this.confirms()) {
      return;
    }
    const payload = new Uint8Array(4);
    new DataView(payload.buffer).setUint32(0, length);
    this.sendFrame(5, payload);
  }

  private breakConnection(): void {
    if (this.closed) {
      return;
    }
    this.socket.reset();
    this.sendFrame(4, new Uint8Array([1]));
    this.close();
  }

  private sendLocalEnd(): void {
    if (this.localEndSent || this.closed) {
      return;
    }
    this.localEndSent = true;
    this.sendFrame(4, new Uint8Array());
    this.closeIfBothEnded();
  }

  private sendFrame(kind: Frame["kind"], payload: Uint8Array): void {
    if (this.closed) {
      return;
    }
    this.send({ kind, channel: this.channel, payload });
  }

  private closeIfBothEnded(): void {
    if (this.localEndSent && this.remoteEnded) {
      this.close();
    }
  }

  private close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.budget.close(this.channel);
    this.onClose(this.channel, this);
  }
}

export class ForwardTable {
  private readonly send: (frame: Frame) => void;
  private readonly reserved = new Set<number>();
  private readonly openChannels = new Map<number, OpenChannel>();
  private readonly budget = new ForwardBudget();
  private confirms = false;

  constructor(send: (frame: Frame) => void) {
    this.send = send;
  }

  setConfirms(on: boolean): void {
    this.confirms = on;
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
    this.budget.open(channel);
    const current = new OpenChannel(
      channel,
      socket,
      this.send,
      this.budget,
      () => this.confirms,
      (number, closed) => {
        if (this.openChannels.get(number) === closed) {
          this.openChannels.delete(number);
        }
      },
    );
    this.openChannels.set(channel, current);
    return current;
  }

  receive(frame: Frame): void {
    if (frame.kind !== 3 && frame.kind !== 4 && frame.kind !== 5) {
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
