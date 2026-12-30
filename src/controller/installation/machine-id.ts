import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { assertNever } from "../../shared/bug";
import type { IdSource } from "../../shared/id-source";
import { failure, type Outcome, success } from "../../shared/outcome";
import { parseSecret, type Secret } from "../../shared/secret";
import { writePrivateFile } from "../data-model/private-file";

const DEFAULT_MACHINE_ID_PATH = "/etc/machine-id";
const MACHINE_VALUE_PATTERN = /^[0-9a-fA-F]{32}$/;
const RANDOM_VALUE_PATTERN = /^[0-9a-f]{32}$/;
const RANDOM_FILE_NAME = "machine-random";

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

export async function readMachineValue(
  env: Record<string, string | undefined>,
  path = DEFAULT_MACHINE_ID_PATH,
): Promise<Outcome<Secret, "no_machine_value">> {
  let fileValue: string | undefined;
  try {
    const text = await readFile(path, "utf8");
    const withoutLineEnd = text.replace(/\r?\n$/, "");
    if (withoutLineEnd.length > 0) {
      fileValue = withoutLineEnd;
    }
  } catch (error) {
    if (errorCode(error) !== "ENOENT") {
      return failure("no_machine_value", `The machine value in ${path} cannot be read.`);
    }
  }

  const value = fileValue ?? env.MANAMURL_MACHINE_VALUE;
  if (value === undefined || value === "") {
    return failure(
      "no_machine_value",
      `There is no machine value in ${path} or in MANAMURL_MACHINE_VALUE.`,
    );
  }
  if (!MACHINE_VALUE_PATTERN.test(value)) {
    return failure("no_machine_value", "The machine value is not 32 hexadecimal digits.");
  }
  const secret = parseSecret(value);
  switch (secret.kind) {
    case "success":
      return secret;
    case "failure":
      return failure("no_machine_value", secret.message);
    case "unknown":
      return failure("no_machine_value", secret.message);
    default:
      return assertNever(secret);
  }
}

export async function machineIdentifier(deps: {
  stateDir: string;
  ids: IdSource;
  readValue: () => Promise<Outcome<Secret, "no_machine_value">>;
}): Promise<Outcome<string, "no_machine_value" | "random_not_usable">> {
  const read = await deps.readValue();
  switch (read.kind) {
    case "failure":
      return failure("no_machine_value", read.message);
    case "unknown":
      return failure("no_machine_value", read.message);
    case "success":
      break;
    default:
      return assertNever(read);
  }

  const randomPath = join(deps.stateDir, RANDOM_FILE_NAME);
  let randomValue: string;
  try {
    const text = await readFile(randomPath, "utf8");
    if (!RANDOM_VALUE_PATTERN.test(text)) {
      return failure(
        "random_not_usable",
        `The machine random value in ${randomPath} is not 32 hexadecimal digits.`,
      );
    }
    randomValue = text;
  } catch (error) {
    if (errorCode(error) !== "ENOENT") {
      return failure(
        "random_not_usable",
        `The machine random value in ${randomPath} cannot be read: ${errorText(error)}`,
      );
    }
    const bytes = deps.ids.randomBytes(16);
    randomValue = Buffer.from(bytes).toString("hex");
    const written = await writePrivateFile(randomPath, randomValue);
    if (written.kind !== "success") {
      return failure(
        "random_not_usable",
        `The machine random value in ${randomPath} cannot be written: ${written.message}`,
      );
    }
  }

  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(read.value.reveal());
  hasher.update(randomValue);
  return success(hasher.digest("hex"));
}
