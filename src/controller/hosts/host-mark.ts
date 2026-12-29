import { assertNever } from "../../shared/bug";
import type { IdSource } from "../../shared/id-source";
import { failure, type Outcome, success } from "../../shared/outcome";
import type { EngineRefusal } from "../engine-results/classify";
import type { EngineAccess } from "../engine-results/engine";
import { ensureObject } from "../engine-results/make-object";

export const HOST_MARK_VOLUME = "manamurl-host";
export const HOST_MARK_LABEL = "manamurl.host";

const MARK_PATTERN = /^[0-9a-f]{32}$/;
const MARK_NOT_VALID_MESSAGE = "The host mark is not valid.";

function hexOf(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function validMark(value: string | undefined): value is string {
  return value !== undefined && MARK_PATTERN.test(value);
}

export async function readOrMakeHostMark(
  engine: EngineAccess,
  ids: IdSource,
): Promise<Outcome<string, "mark_not_valid" | EngineRefusal>> {
  const value = hexOf(ids.randomBytes(16));
  const result = await ensureObject(engine, {
    object: { kind: "volume", name: HOST_MARK_VOLUME },
    args: [
      "volume",
      "create",
      "--label",
      "manamurl.managed=1",
      "--label",
      `${HOST_MARK_LABEL}=${value}`,
      HOST_MARK_VOLUME,
    ],
    isOurs: (data) => validMark(data.labels[HOST_MARK_LABEL]),
  });

  switch (result.kind) {
    case "success": {
      const mark = result.value.data.labels[HOST_MARK_LABEL];
      if (!validMark(mark)) {
        return failure("mark_not_valid", MARK_NOT_VALID_MESSAGE);
      }
      return success(mark);
    }
    case "failure":
      if (result.reason === "not_ours") {
        return failure("mark_not_valid", MARK_NOT_VALID_MESSAGE);
      }
      return failure(result.reason, result.message, result.externalText);
    case "unknown":
      return result;
    default:
      return assertNever(result);
  }
}
