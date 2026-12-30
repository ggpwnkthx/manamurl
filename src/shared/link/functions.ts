import { type Outcome, success, unknown } from "../outcome";

export type LinkFunction = "tcp.confirm" | "devices" | "engine.details" | "file.version";

const BAD_ANSWER_TEXT = "the answer of engine.wait is not correct";

export function functionFor(method: string): LinkFunction | undefined {
  switch (method) {
    case "devices.put":
    case "device.open":
      return "devices";
    case "fs.write":
      return "file.version";
    default:
      return undefined;
  }
}

export function engineWaitAnswer(
  supportsDetails: boolean,
  value: unknown,
): Outcome<{ ready: boolean; cause?: string }, never> {
  if (!supportsDetails) {
    if (value === true) {
      return success({ ready: true });
    }
    if (value === false) {
      return success({ ready: false });
    }
    return unknown("bad_answer", BAD_ANSWER_TEXT);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return unknown("bad_answer", BAD_ANSWER_TEXT);
  }
  const record = value as { ready?: unknown; cause?: unknown };
  if (typeof record.ready !== "boolean") {
    return unknown("bad_answer", BAD_ANSWER_TEXT);
  }
  if (record.cause !== undefined && typeof record.cause !== "string") {
    return unknown("bad_answer", BAD_ANSWER_TEXT);
  }
  if (typeof record.cause === "string") {
    return success({ ready: record.ready, cause: record.cause });
  }
  return success({ ready: record.ready });
}
