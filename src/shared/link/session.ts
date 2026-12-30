import { assertNever, Bug } from "../bug";
import type { Clock } from "../clock";
import { failure, type Outcome, success, unknown } from "../outcome";
import { outsideText, stripControlCharacters } from "../outside-text";
import { LINK_CATALOG, type LinkCatalogEntry, limitFor, notReady } from "./catalog";
import { encodeFrame, type Frame, FrameReader } from "./frames";
import { functionFor, type LinkFunction } from "./functions";
import { type LinkMessage, parseMessage } from "./messages";
import type { ProtocolRules } from "./protocol";

export type RequestReason = "refused" | "too_large" | "function_absent" | "not_in_protocol";

export type LinkHandlers = Record<string, (params: unknown) => Promise<Outcome<unknown, string>>>;

export type LinkSessionDeps = {
  side: "controller" | "supervisor";
  send(bytes: Uint8Array): void;
  drop(cause: string): void;
  clock: Clock;
  handlers: LinkHandlers;
  onEvent(name: string, data: unknown): void;
  onData(frame: Frame): void;
  catalog?: Record<string, LinkCatalogEntry>;
  requestGate?: (method: string) => Promise<Outcome<true, string>>;
};

const TIMEOUT_TEXT = "the request has no answer before its time limit";
const CONNECTION_LOST_TEXT = "the link is closed before the answer";
const BAD_ANSWER_TEXT = "the answer does not have the fields of its operation";
const LINK_FUNCTIONS: readonly LinkFunction[] = [
  "tcp.confirm",
  "devices",
  "engine.details",
  "file.version",
];

function isLinkFunction(name: string): name is LinkFunction {
  return (LINK_FUNCTIONS as readonly string[]).includes(name);
}

type PendingRequest = {
  readonly method: string;
  readonly rules: ProtocolRules | undefined;
  readonly answerSchema: LinkCatalogEntry["answer"];
  readonly resolve: (result: Outcome<unknown, RequestReason>) => void;
  cancelTimer: () => void;
};

export class LinkSession {
  private readonly deps: LinkSessionDeps;
  private readonly catalog: Record<string, LinkCatalogEntry>;
  private readonly reader = new FrameReader();
  private readonly pending = new Map<number, PendingRequest>();
  private readonly textEncoder = new TextEncoder();
  private readonly textDecoder = new TextDecoder();
  private nextId = 1;
  private closed = false;
  private rules: ProtocolRules | undefined;
  private gateQueue: Promise<void> = Promise.resolve();
  private readonly peerFunctions = new Set<LinkFunction>();

  constructor(deps: LinkSessionDeps) {
    this.deps = deps;
    this.catalog = deps.catalog ?? LINK_CATALOG;
  }

  setRules(rules: ProtocolRules): void {
    this.rules = rules;
  }

  setPeerFunctions(names: readonly string[]): void {
    this.peerFunctions.clear();
    for (const name of names) {
      if (isLinkFunction(name)) {
        this.peerFunctions.add(name);
      }
    }
  }

  peerSupports(name: LinkFunction): boolean {
    return this.peerFunctions.has(name);
  }

  request(
    method: string,
    params: unknown,
    limit?: number,
  ): Promise<Outcome<unknown, RequestReason>> {
    const required = functionFor(method);
    if (required !== undefined && !this.peerFunctions.has(required)) {
      return Promise.resolve(failure("function_absent", required));
    }
    if (this.closed) {
      return Promise.resolve(unknown("connection_lost", CONNECTION_LOST_TEXT));
    }
    const rules = this.rules;
    if (rules !== undefined && !rules.methods.includes(method)) {
      return Promise.resolve(failure("not_in_protocol", method));
    }
    const id = this.nextId;
    this.nextId += 1;
    const limitMs = limit === undefined ? limitFor(method) : limit;
    const encodedParams = rules?.encodeRequest(method, params) ?? params;
    const message: LinkMessage = { t: "req", id, m: method, p: encodedParams };
    const encoded = this.encodeJson(message);
    if (encoded.kind === "failure") {
      return Promise.resolve(failure("too_large", encoded.message));
    }
    if (encoded.kind === "unknown") {
      throw new Bug("encodeFrame gave an unknown result");
    }

    const answerSchema = this.catalog[method]?.answer ?? notReady;
    return new Promise<Outcome<unknown, RequestReason>>((resolve) => {
      const pending: PendingRequest = {
        method,
        rules,
        answerSchema,
        resolve,
        cancelTimer: () => {},
      };
      this.pending.set(id, pending);
      if (limitMs > 0) {
        pending.cancelTimer = this.deps.clock.after(limitMs, () => {
          this.settle(id, unknown("timeout", TIMEOUT_TEXT));
        });
      }
      this.deps.send(encoded.value);
    });
  }

  notify(event: string, data: unknown): void {
    const message: LinkMessage = { t: "evt", e: event, d: data };
    const encoded = this.encodeJson(message);
    if (encoded.kind === "success") {
      this.deps.send(encoded.value);
    } else if (encoded.kind === "unknown") {
      throw new Bug("encodeFrame gave an unknown result");
    }
  }

  sendData(frame: Frame): Outcome<true, "too_large"> {
    const encoded = encodeFrame(frame);
    if (encoded.kind === "failure") {
      return failure("too_large", encoded.message);
    }
    if (encoded.kind === "unknown") {
      throw new Bug("encodeFrame gave an unknown result");
    }
    this.deps.send(encoded.value);
    return success(true);
  }

  receive(data: Uint8Array): void {
    if (this.closed) {
      return;
    }
    const read = this.reader.push(data);
    if (read.kind === "failure") {
      this.deps.drop(read.reason);
      this.close();
      return;
    }
    if (read.kind === "unknown") {
      throw new Bug("FrameReader gave an unknown result");
    }

    for (const frame of read.value) {
      if (frame.kind !== 0) {
        this.deps.onData(frame);
        continue;
      }
      const raw: unknown = JSON.parse(this.textDecoder.decode(frame.payload));
      const parsed = parseMessage(raw);
      if (parsed.kind === "failure") {
        this.handleDamagedMessage(raw);
        continue;
      }
      if (parsed.kind === "unknown") {
        throw new Bug("parseMessage gave an unknown result");
      }
      const message = parsed.value;
      switch (message.t) {
        case "res":
          this.handleResponse(message);
          break;
        case "req":
          this.handleRequest(message);
          break;
        case "evt":
          this.handleEvent(message);
          break;
        default:
          assertNever(message);
      }
    }
  }

  close(): void {
    if (this.closed) {
      return;
    }
    this.closed = true;
    for (const id of [...this.pending.keys()]) {
      this.settle(id, unknown("connection_lost", CONNECTION_LOST_TEXT));
    }
  }

  private settle(id: number, result: Outcome<unknown, RequestReason>): void {
    const pending = this.pending.get(id);
    if (pending === undefined) {
      return;
    }
    this.pending.delete(id);
    pending.cancelTimer();
    pending.resolve(result);
  }

  private encodeJson(message: LinkMessage): Outcome<Uint8Array, "too_large"> {
    const payload = this.textEncoder.encode(JSON.stringify(message));
    return encodeFrame({ kind: 0, channel: 0, payload });
  }

  private sendJson(message: LinkMessage): void {
    const encoded = this.encodeJson(message);
    if (encoded.kind === "success") {
      this.deps.send(encoded.value);
    } else if (encoded.kind === "unknown") {
      throw new Bug("encodeFrame gave an unknown result");
    }
  }

  private handleResponse(message: Extract<LinkMessage, { t: "res" }>): void {
    const pending = this.pending.get(message.id);
    if (pending === undefined) {
      return;
    }
    if (!message.ok) {
      this.settle(message.id, failure("refused", message.e));
      return;
    }
    const decoded = pending.rules?.decodeAnswer(pending.method, message.r) ?? message.r;
    const parsed = pending.answerSchema.safeParse(decoded);
    if (!parsed.success) {
      this.settle(message.id, unknown("bad_answer", BAD_ANSWER_TEXT));
      return;
    }
    this.settle(message.id, success(parsed.data));
  }

  private handleDamagedMessage(raw: unknown): void {
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      return;
    }
    const record = raw as Record<string, unknown>;
    if (record.t !== "res" || typeof record.id !== "number") {
      return;
    }
    if (this.pending.has(record.id)) {
      this.settle(record.id, unknown("bad_answer", BAD_ANSWER_TEXT));
    }
  }

  private handleRequest(message: Extract<LinkMessage, { t: "req" }>): void {
    const method = stripControlCharacters(outsideText(message.m, "service")).slice(0, 64);
    const requestGate = this.deps.requestGate;
    if (requestGate === undefined || method === "hello" || method === "ping") {
      this.routeRequest(message, method);
      return;
    }
    let pending: Promise<Outcome<true, string>>;
    try {
      pending = requestGate(method);
    } catch {
      pending = Promise.reject(new Error("the request gate failed"));
    }
    const run = async (): Promise<void> => {
      try {
        const allowed = await pending;
        if (this.closed) {
          return;
        }
        switch (allowed.kind) {
          case "success":
            this.routeRequest(message, method);
            return;
          case "failure":
          case "unknown":
            this.sendJson({ t: "res", id: message.id, ok: false, e: allowed.message });
            return;
          default:
            assertNever(allowed);
        }
      } catch {
        if (!this.closed) {
          this.sendJson({ t: "res", id: message.id, ok: false, e: "the operation failed" });
        }
      }
    };
    const previous = this.gateQueue;
    this.gateQueue = previous.then(run, run);
  }

  private routeRequest(message: Extract<LinkMessage, { t: "req" }>, method: string): void {
    const entry = this.catalog[method];
    const handler = this.deps.handlers[method];
    const otherSide = this.deps.side === "controller" ? "supervisor" : "controller";
    if (
      entry === undefined ||
      entry.sender !== otherSide ||
      entry.params === notReady ||
      entry.answer === notReady ||
      handler === undefined
    ) {
      this.sendJson({
        t: "res",
        id: message.id,
        ok: false,
        e: `not permitted: ${method}`,
      });
      return;
    }
    const parsed = entry.params.safeParse(message.p);
    if (!parsed.success) {
      this.sendJson({
        t: "res",
        id: message.id,
        ok: false,
        e: `bad parameters: ${method}`,
      });
      return;
    }
    void this.runHandler(message.id, handler, parsed.data);
  }

  private async runHandler(
    id: number,
    handler: LinkHandlers[string],
    params: unknown,
  ): Promise<void> {
    let result: Outcome<unknown, string>;
    try {
      result = await handler(params);
    } catch {
      this.sendJson({
        t: "res",
        id,
        ok: false,
        e: "the operation failed",
      });
      return;
    }
    switch (result.kind) {
      case "success":
        this.sendJson({ t: "res", id, ok: true, r: result.value });
        break;
      case "failure":
        this.sendJson({ t: "res", id, ok: false, e: result.message });
        break;
      case "unknown":
        this.sendJson({
          t: "res",
          id,
          ok: false,
          e: `not known: ${result.message}`,
        });
        break;
      default:
        return assertNever(result);
    }
  }

  private handleEvent(message: Extract<LinkMessage, { t: "evt" }>): void {
    const entry = this.catalog[message.e];
    const otherSide = this.deps.side === "controller" ? "supervisor" : "controller";
    if (
      entry === undefined ||
      entry.seconds !== "event" ||
      entry.sender !== otherSide ||
      entry.params === notReady
    ) {
      return;
    }
    const parsed = entry.params.safeParse(message.d);
    if (!parsed.success) {
      return;
    }
    this.deps.onEvent(message.e, parsed.data);
  }
}
