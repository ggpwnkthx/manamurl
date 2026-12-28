import { readdirSync } from "node:fs";
import { join } from "node:path";
import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { SUPERVISOR_LOG_LIMIT_BYTES } from "../../shared/log/memory-log";
import {
  ABSENT,
  type Found,
  failure,
  found,
  type Outcome,
  success,
  unknown,
} from "../../shared/outcome";
import { type OutsideText, outsideText } from "../../shared/outside-text";
import { readPrivateFile, writePrivateFile } from "../data-model/private-file";
import type { Logger } from "./logger";
import type { SecretRegistry } from "./redact";

export const SUPERVISOR_LOG_WAIT_MS = 5000; // DGN-48

function logAbsent(logger: Logger, workspaceId: string, message: string): void {
  logger.log({
    level: "warn",
    event: "supervisor.log_absent",
    message,
    workspace: workspaceId,
    code: "workspace-no-answer",
    cause: message,
  });
}

function newestLinesWithinLimit(text: string, limit: number): string {
  if (Buffer.byteLength(text) <= limit) {
    return text;
  }
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const kept: string[] = [];
  let totalBytes = 0;
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index];
    if (line === undefined) {
      continue;
    }
    const lineBytes = Buffer.byteLength(line);
    if (totalBytes + lineBytes > limit) {
      break;
    }
    kept.unshift(line);
    totalBytes += lineBytes;
  }
  return kept.join("");
}

function errorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = error.code;
    if (typeof code === "string") {
      return code;
    }
  }
  return undefined;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function keepSupervisorLog(
  context: {
    stateDirectory: string;
    clock: Clock;
    logger: Logger;
    registry: SecretRegistry;
  },
  workspaceId: string,
  fetchLog: () => Promise<Outcome<string>>,
): Promise<Outcome<string, "not_writable">> {
  const answer = await new Promise<Outcome<string> | "timed-out">((resolve) => {
    let settled = false;
    const cancel = context.clock.after(SUPERVISOR_LOG_WAIT_MS, () => {
      if (settled) {
        return;
      }
      settled = true;
      resolve("timed-out");
    });
    void fetchLog().then((result) => {
      if (settled) {
        return;
      }
      settled = true;
      cancel();
      resolve(result);
    });
  });

  if (answer === "timed-out") {
    const message = "the supervisor gave no log in 5 seconds";
    logAbsent(context.logger, workspaceId, message);
    return unknown("timeout", message);
  }

  if (answer.kind !== "success") {
    logAbsent(context.logger, workspaceId, answer.message);
    return answer as Outcome<string, "not_writable">;
  }

  const cut = newestLinesWithinLimit(answer.value, SUPERVISOR_LOG_LIMIT_BYTES);
  const redacted = context.registry.redact(cut);
  const path = join(context.stateDirectory, `supervisor-${workspaceId}-${context.clock.now()}.log`);
  const written = await writePrivateFile(path, redacted);
  switch (written.kind) {
    case "success":
      return success(path);
    case "failure":
    case "unknown":
      return written;
    default:
      return assertNever(written);
  }
}

export async function readSupervisorLog(
  stateDirectory: string,
  workspaceId: string,
): Promise<Outcome<Found<OutsideText>, "not_readable">> {
  const prefix = `supervisor-${workspaceId}-`;
  let names: string[];
  try {
    names = readdirSync(stateDirectory);
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return success(ABSENT);
    }
    return failure("not_readable", errorText(error));
  }

  let bestName: string | undefined;
  let bestTime = Number.NEGATIVE_INFINITY;
  for (const name of names) {
    if (!name.startsWith(prefix) || !name.endsWith(".log")) {
      continue;
    }
    const timePart = name.slice(prefix.length, name.length - ".log".length);
    if (!/^\d+$/.test(timePart)) {
      continue;
    }
    const time = Number(timePart);
    if (time > bestTime) {
      bestTime = time;
      bestName = name;
    }
  }
  if (bestName === undefined) {
    return success(ABSENT);
  }

  const read = await readPrivateFile(join(stateDirectory, bestName));
  switch (read.kind) {
    case "success":
      if (!read.value.found) {
        return success(ABSENT);
      }
      return success(found(outsideText(read.value.item, "agent")));
    case "failure":
    case "unknown":
      return failure("not_readable", read.message);
    default:
      return assertNever(read);
  }
}
