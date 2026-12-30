import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { assertNever, Bug } from "../shared/bug";
import { encodeFrame, type Frame, FrameReader } from "../shared/link/frames";
import { type LinkMessage, parseMessage } from "../shared/link/messages";
import type { ScriptedAnswer, ScriptedStep, SupervisorScript } from "./test-supervisor";

const SCRIPT_FILE = "script.json";
const RECORDS_FILE = "records.jsonl";
const CONTROL_SOCKET = "control.sock";
const PROCESS_COUNTER_FILE = "process-counter";

const directory = process.argv[2] ?? "";
if (directory === "") {
  throw new Bug("the test supervisor needs a directory");
}

const script = JSON.parse(readFileSync(join(directory, SCRIPT_FILE), "utf8")) as SupervisorScript;
const processNumber = nextProcessNumber();
writeFileSync(join(directory, `process-${processNumber}.pid`), String(process.pid));

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const reader = new FrameReader();
let nextRequestId = 1;
let started = false;

function nextProcessNumber(): number {
  const path = join(directory, PROCESS_COUNTER_FILE);
  let current = 0;
  if (existsSync(path)) {
    const parsed = Number.parseInt(readFileSync(path, "utf8").trim(), 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      current = parsed;
    }
  }
  const next = current + 1;
  writeFileSync(path, `${next}\n`);
  return next;
}

function appendRecord(record: Record<string, unknown>): void {
  appendFileSync(join(directory, RECORDS_FILE), `${JSON.stringify(record)}\n`);
}

function writeBytes(bytes: Uint8Array): void {
  process.stdout.write(bytes);
}

function writeFrame(frame: Frame): void {
  const encoded = encodeFrame(frame);
  if (encoded.kind === "failure") {
    throw new Bug("the scripted frame is too large");
  }
  if (encoded.kind === "unknown") {
    throw new Bug("encodeFrame gave an unknown result");
  }
  writeBytes(encoded.value);
}

function sendMessage(message: LinkMessage): void {
  writeFrame({
    kind: 0,
    channel: 0,
    payload: textEncoder.encode(JSON.stringify(message)),
  });
}

function decodeHex(text: string): Uint8Array {
  if (text.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(text)) {
    throw new Bug("the raw answer is not hexadecimal text");
  }
  const bytes = new Uint8Array(text.length / 2);
  for (let index = 0; index < bytes.length; index++) {
    const byte = Number.parseInt(text.slice(index * 2, index * 2 + 2), 16);
    if (!Number.isInteger(byte) || byte < 0 || byte > 255) {
      throw new Bug("the raw answer is not hexadecimal text");
    }
    bytes[index] = byte;
  }
  return bytes;
}

function executeStep(step: ScriptedStep): void {
  if ("request" in step) {
    const id = nextRequestId;
    nextRequestId += 1;
    sendMessage({ t: "req", id, m: step.request, p: step.params });
    return;
  }
  if ("event" in step) {
    sendMessage({ t: "evt", e: step.event, d: step.data });
    return;
  }
  if ("raw" in step) {
    writeBytes(decodeHex(step.raw));
    return;
  }
  writeFrame({
    kind: step.frame.kind as Frame["kind"],
    channel: step.frame.channel,
    payload: textEncoder.encode(step.frame.payload),
  });
}

function nextAnswerIndex(method: string): number {
  const path = join(directory, "answer-counters.json");
  const counters: Record<string, number> = {};
  if (existsSync(path)) {
    const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      for (const [key, value] of Object.entries(parsed)) {
        if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
          counters[key] = value;
        }
      }
    }
  }
  const index = counters[method] ?? 0;
  counters[method] = index + 1;
  writeFileSync(path, JSON.stringify(counters));
  return index;
}

function chooseAnswer(method: string): ScriptedAnswer {
  const answers = script.answers[method];
  if (answers !== undefined && answers.length > 0) {
    const index = nextAnswerIndex(method);
    const selected = answers[Math.min(index, answers.length - 1)];
    if (selected === undefined) {
      throw new Bug("the scripted answer is absent");
    }
    return selected;
  }
  if (method === "hello") {
    return {
      ok: {
        protocol: script.protocol,
        instance: script.instance,
        revision: 0,
        supports: script.supports,
        needs: script.needs,
      },
    };
  }
  return { error: "not in the script" };
}

function afterHello(method: string): () => void {
  return () => {
    if (method !== "hello" || started) {
      return;
    }
    started = true;
    for (const step of script.onStart ?? []) {
      executeStep(step);
    }
  };
}

function applyAnswer(id: number, answer: ScriptedAnswer, after: () => void): void {
  if ("silent" in answer) {
    return;
  }
  if ("exit" in answer) {
    process.exit(answer.exit);
  }
  if ("raw" in answer) {
    writeBytes(decodeHex(answer.raw));
    after();
    return;
  }
  if ("afterMs" in answer) {
    setTimeout(() => {
      sendMessage({ t: "res", id, ok: true, r: answer.ok });
      after();
    }, answer.afterMs);
    return;
  }
  if ("error" in answer) {
    sendMessage({ t: "res", id, ok: false, e: answer.error });
    after();
    return;
  }
  sendMessage({ t: "res", id, ok: true, r: answer.ok });
  after();
}

function handleRequest(message: Extract<LinkMessage, { t: "req" }>): void {
  appendRecord({
    type: "request",
    process: processNumber,
    id: message.id,
    method: message.m,
    params: message.p,
  });
  applyAnswer(message.id, chooseAnswer(message.m), afterHello(message.m));
}

function handleResponse(message: Extract<LinkMessage, { t: "res" }>): void {
  appendRecord({
    type: "response",
    process: processNumber,
    response: message,
  });
}

function receive(bytes: Uint8Array): void {
  const frames = reader.push(bytes);
  if (frames.kind === "failure") {
    process.exit(1);
  }
  if (frames.kind === "unknown") {
    throw new Bug("FrameReader gave an unknown result");
  }
  for (const frame of frames.value) {
    if (frame.kind !== 0) {
      continue;
    }
    const raw: unknown = JSON.parse(textDecoder.decode(frame.payload));
    const parsed = parseMessage(raw);
    if (parsed.kind === "failure") {
      continue;
    }
    if (parsed.kind === "unknown") {
      throw new Bug("parseMessage gave an unknown result");
    }
    const message = parsed.value;
    switch (message.t) {
      case "req":
        handleRequest(message);
        break;
      case "res":
        handleResponse(message);
        break;
      case "evt":
        break;
      default:
        assertNever(message);
    }
  }
}

const socketPath = join(directory, CONTROL_SOCKET);
if (existsSync(socketPath)) {
  rmSync(socketPath, { force: true });
}
const server = createServer((socket) => {
  let buffer = "";
  socket.setEncoding("utf8");
  socket.on("data", (chunk: string) => {
    buffer += chunk;
    while (true) {
      const newline = buffer.indexOf("\n");
      if (newline < 0) {
        break;
      }
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      if (line.trim() === "") {
        continue;
      }
      executeStep(JSON.parse(line) as ScriptedStep);
      socket.write("ok\n");
    }
  });
});
server.listen(socketPath);

async function readInput(): Promise<void> {
  const input = Bun.stdin.stream().getReader();
  while (true) {
    const chunk = await input.read();
    if (chunk.done) {
      break;
    }
    if (chunk.value !== undefined) {
      receive(chunk.value);
    }
  }
}

void readInput().catch((error: unknown) => {
  const text = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${text}\n`);
  process.exit(1);
});
