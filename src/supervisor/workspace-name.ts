import { constants, readFileSync } from "node:fs";
import { type FileHandle, open, readFile, rename, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { systemIdSource } from "../shared/id-source";
import type { LinkHandlers } from "../shared/link/session";
import { ABSENT, type Found, failure, found, type Outcome, success } from "../shared/outcome";
import { WorkspaceName } from "../shared/records/identifiers";
import type { OperationRecord } from "./operation-record";
import { runRecordedChange } from "./run-recorded-change";

type RenameParams = {
  readonly op: string;
  readonly name: string;
};

const READ_FAILED_MESSAGE = "The workspace name file could not be read.";
const WRITE_FAILED_MESSAGE = "The workspace name could not be saved.";
const BAD_PARAMETERS_MESSAGE = "bad parameters: rename";

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function readPresentName(file: string): string | undefined {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
  return WorkspaceName.safeParse(text).success ? text : undefined;
}

async function examineName(file: string, name: string): Promise<Outcome<Found<unknown>>> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    const code = errorCode(error);
    if (code === "ENOENT" || code === "ENOTDIR") {
      return success(ABSENT);
    }
    return failure("not_readable", READ_FAILED_MESSAGE, errorText(error));
  }
  if (text === name) {
    return success(found({ name }));
  }
  return success(ABSENT);
}

async function closeQuietly(handle: FileHandle): Promise<void> {
  try {
    await handle.close();
  } catch (error) {
    void error;
  }
}

async function writeName(file: string, name: string): Promise<Outcome<{ name: string }>> {
  const directory = dirname(file);
  const base = basename(file);
  const temporary = join(directory, `.${base}.manamurl-${systemIdSource.randomId(8)}`);
  let handle: FileHandle | undefined;
  let created = false;
  let renamed = false;
  try {
    try {
      handle = await open(
        temporary,
        constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL,
        0o600,
      );
      created = true;
      await handle.writeFile(name, "utf8");
      await handle.sync();
    } catch (error) {
      return failure("not_written", WRITE_FAILED_MESSAGE, errorText(error));
    } finally {
      if (handle !== undefined) {
        await closeQuietly(handle);
      }
    }
    try {
      await rename(temporary, file);
      renamed = true;
    } catch (error) {
      return failure("not_written", WRITE_FAILED_MESSAGE, errorText(error));
    }
    return success({ name });
  } finally {
    if (created && !renamed) {
      try {
        await unlink(temporary);
      } catch (error) {
        void error;
      }
    }
  }
}

export function nameHandlers(
  file: string,
  record: OperationRecord,
): { handlers: LinkHandlers; name(): string | undefined } {
  const handlers: LinkHandlers = {
    rename: async (rawParams) => {
      const params = rawParams as Partial<RenameParams>;
      const name = params.name;
      if (typeof name !== "string" || !WorkspaceName.safeParse(name).success) {
        return failure("bad_parameters", BAD_PARAMETERS_MESSAGE);
      }
      const request: RenameParams = { op: params.op ?? "", name };
      return await runRecordedChange(
        record,
        { op: request.op, method: "rename", params: request },
        async () => await examineName(file, request.name),
        async () => await writeName(file, request.name),
      );
    },
  };
  return {
    handlers,
    name: () => readPresentName(file),
  };
}
