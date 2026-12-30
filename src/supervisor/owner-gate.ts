import { readFile, stat } from "node:fs/promises";
import { assertNever } from "../shared/bug";
import { ABSENT, type Found, failure, found, type Outcome, success } from "../shared/outcome";
import { type OwnershipRecord, ownershipSchema } from "../shared/ownership";

const NOT_OWNER_UNKNOWN_TEXT = "not_owner: not known";
const NOT_READABLE_TEXT = "the ownership record could not be read";

function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function readOwnerFile(path: string): Promise<Outcome<Found<OwnershipRecord>>> {
  let text: string;
  try {
    const info = await stat(path);
    if ((info.mode & 0o444) === 0) {
      return failure("not_readable", `${NOT_READABLE_TEXT}: the file has no read permission`);
    }
    text = await readFile(path, "utf8");
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return success(ABSENT);
    }
    return failure("not_readable", `${NOT_READABLE_TEXT}: ${errorText(error)}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return failure("bad_record", `the ownership record is not JSON: ${errorText(error)}`);
  }
  const checked = ownershipSchema.safeParse(parsed);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    return failure(
      "bad_record",
      `the ownership record is not correct: ${issue?.message ?? "invalid value"}`,
    );
  }
  return success(found(checked.data));
}

export class OwnerGate {
  private readonly readRecord: () => Promise<Outcome<Found<OwnershipRecord>>>;

  constructor(readRecord: () => Promise<Outcome<Found<OwnershipRecord>>>) {
    this.readRecord = readRecord;
  }

  async check(controllerId: string | undefined): Promise<Outcome<true, "not_owner" | "no_record">> {
    const record = await this.readRecord();
    switch (record.kind) {
      case "failure":
      case "unknown":
        return failure("no_record", NOT_OWNER_UNKNOWN_TEXT);
      case "success": {
        if (!record.value.found) {
          return failure("no_record", NOT_OWNER_UNKNOWN_TEXT);
        }
        if (controllerId === undefined || controllerId !== record.value.item.controllerId) {
          return failure("not_owner", `not_owner: ${record.value.item.controllerId}`);
        }
        return success(true);
      }
      default:
        return assertNever(record);
    }
  }

  owner(): Promise<Outcome<Found<OwnershipRecord>>> {
    return this.readRecord();
  }
}
