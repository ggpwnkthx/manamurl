import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readdir, rename, stat, unlink } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { assertNever, Bug } from "../shared/bug";
import { systemIdSource } from "../shared/id-source";
import type { LinkHandlers } from "../shared/link/session";
import { ABSENT, type Found, failure, found, type Outcome, success } from "../shared/outcome";
import type { OperationRecord } from "./operation-record";
import { runRecordedChange } from "./run-recorded-change";
import { openInside } from "./workspace-path";

export const READ_LIMIT_BYTES = 20971520; // LNK-33
const LIST_LIMIT_ITEMS = 5000; // LNK-34

type FileItem = {
  name: string;
  kind: "file" | "directory" | "link" | "other";
  size: number;
};

type WriteParams = {
  op: string;
  path: string;
  contents: string;
  saveVersion: string;
};

type WriteResult = { path: string; version: string };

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

function isAbsent(error: unknown): boolean {
  const code = errorCode(error);
  return code === "ENOENT" || code === "ENOTDIR";
}

function tooLarge(size: number): Outcome<never, "too_large"> {
  return failure(
    "too_large",
    `The file has ${size} bytes. The limit is ${READ_LIMIT_BYTES} bytes.`,
  );
}

function itemKind(stats: Awaited<ReturnType<typeof lstat>>): FileItem["kind"] {
  if (stats.isSymbolicLink()) {
    return "link";
  }
  if (stats.isDirectory()) {
    return "directory";
  }
  if (stats.isFile()) {
    return "file";
  }
  return "other";
}

async function readFileVersion(
  roots: readonly string[],
  path: string,
): Promise<Outcome<string | null, "outside" | "absent" | "not_readable">> {
  const opened = await openInside(roots, path, constants.O_RDONLY);
  switch (opened.kind) {
    case "failure":
      if (opened.reason === "absent") {
        return success(null);
      }
      return failure(opened.reason, `${opened.reason}: ${path}`, opened.externalText);
    case "unknown":
      throw new Bug(opened.message);
    case "success":
      break;
    default:
      return assertNever(opened);
  }

  const { handle } = opened.value;
  try {
    const info = await handle.stat();
    if (!info.isFile()) {
      return failure("not_readable", `not_readable: ${path}`);
    }
    const hash = createHash("sha256");
    const buffer = Buffer.allocUnsafe(65536);
    let position = 0;
    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
      if (bytesRead === 0) {
        break;
      }
      hash.update(buffer.subarray(0, bytesRead));
      position += bytesRead;
    }
    return success(hash.digest("hex"));
  } catch (error) {
    return failure("not_readable", `not_readable: ${path}`, errorText(error));
  } finally {
    await handle.close();
  }
}

async function examineWrite(
  roots: readonly string[],
  params: WriteParams,
): Promise<Outcome<Found<unknown>>> {
  const contents = Buffer.from(params.contents, "base64");
  const expected = createHash("sha256").update(contents).digest("hex");
  const present = await readFileVersion(roots, params.path);
  if (present.kind === "success" && present.value === expected) {
    return success(found({ path: params.path, version: expected }));
  }
  return success(ABSENT);
}

async function writeContents(
  roots: readonly string[],
  params: WriteParams,
): Promise<Outcome<WriteResult, string>> {
  const contents = Buffer.from(params.contents, "base64");
  if (contents.length > READ_LIMIT_BYTES) {
    return tooLarge(contents.length);
  }
  const version = createHash("sha256").update(contents).digest("hex");
  const directory = dirname(params.path);
  const name = basename(params.path);
  const opened = await openInside(roots, directory, constants.O_RDONLY | constants.O_DIRECTORY);
  switch (opened.kind) {
    case "failure":
      return failure(opened.reason, `${opened.reason}: ${params.path}`, opened.externalText);
    case "unknown":
      throw new Bug(opened.message);
    case "success":
      break;
    default:
      return assertNever(opened);
  }

  const directoryHandle = opened.value.handle;
  const directoryPath = `/proc/self/fd/${directoryHandle.fd}`;
  const tempPath = `${directoryPath}/.${name}.manamurl-${systemIdSource.randomId(8)}`;
  const finalPath = `${directoryPath}/${name}`;
  let tempCreated = false;
  let renamed = false;
  try {
    let mode = 0o644;
    try {
      const presentStats = await stat(finalPath);
      mode = presentStats.mode & 0o777;
    } catch (error) {
      if (!isAbsent(error)) {
        return failure("not_readable", `not_readable: ${params.path}`, errorText(error));
      }
    }

    const tempHandle = await open(
      tempPath,
      constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL,
      mode,
    );
    tempCreated = true;
    try {
      await tempHandle.writeFile(contents);
      await tempHandle.chmod(mode);
      await tempHandle.sync();
    } finally {
      await tempHandle.close();
    }

    const present = await readFileVersion(roots, params.path);
    switch (present.kind) {
      case "failure":
        return present;
      case "unknown":
        throw new Bug(present.message);
      case "success":
        break;
      default:
        return assertNever(present);
    }
    const presentVersion = present.value;
    if (params.saveVersion === "absent") {
      if (presentVersion !== null) {
        return failure("version_changed", `version_changed: ${presentVersion}`);
      }
    } else if (presentVersion !== params.saveVersion) {
      return failure("version_changed", `version_changed: ${presentVersion ?? "absent"}`);
    }
    await rename(tempPath, finalPath);
    renamed = true;
    return success({ path: params.path, version });
  } catch (error) {
    return failure("not_readable", `not_readable: ${params.path}`, errorText(error));
  } finally {
    if (tempCreated && !renamed) {
      try {
        await unlink(tempPath);
      } catch (error) {
        void error;
      }
    }
    try {
      await directoryHandle.close();
    } catch (error) {
      void error;
    }
  }
}

export function fileHandlers(roots: readonly string[], record: OperationRecord): LinkHandlers {
  return {
    "fs.read": async (rawParams) => {
      const { path } = rawParams as { path: string };
      const opened = await openInside(roots, path, constants.O_RDONLY);
      switch (opened.kind) {
        case "failure":
          return failure(opened.reason, `${opened.reason}: ${path}`, opened.externalText);
        case "unknown":
          throw new Bug(opened.message);
        case "success":
          break;
        default:
          return assertNever(opened);
      }

      const { handle } = opened.value;
      try {
        const before = await handle.stat();
        if (!before.isFile()) {
          return failure("not_a_file", "The path is not a file.");
        }
        if (before.size > READ_LIMIT_BYTES) {
          return tooLarge(before.size);
        }

        const chunks: Buffer[] = [];
        let total = 0;
        while (true) {
          const room = READ_LIMIT_BYTES + 1 - total;
          const chunkBytes = Math.min(65536, room);
          const buffer = Buffer.allocUnsafe(chunkBytes);
          const { bytesRead } = await handle.read(buffer, 0, chunkBytes, total);
          if (bytesRead === 0) {
            break;
          }
          total += bytesRead;
          chunks.push(bytesRead === chunkBytes ? buffer : buffer.subarray(0, bytesRead));
          if (total > READ_LIMIT_BYTES) {
            const current = await handle.stat();
            return tooLarge(Math.max(current.size, total));
          }
        }

        const after = await handle.stat();
        if (after.size > READ_LIMIT_BYTES) {
          return tooLarge(after.size);
        }
        const contents = Buffer.concat(chunks, total);
        const version = createHash("sha256").update(contents).digest("hex");
        return success({ contents: contents.toString("base64"), version });
      } catch (error) {
        return failure("not_readable", `not_readable: ${path}`, errorText(error));
      } finally {
        await handle.close();
      }
    },
    "fs.list": async (rawParams) => {
      const { path } = rawParams as { path: string };
      const opened = await openInside(roots, path, constants.O_RDONLY);
      switch (opened.kind) {
        case "failure":
          return failure(opened.reason, `${opened.reason}: ${path}`, opened.externalText);
        case "unknown":
          throw new Bug(opened.message);
        case "success":
          break;
        default:
          return assertNever(opened);
      }

      const { handle } = opened.value;
      try {
        const directoryPath = `/proc/self/fd/${handle.fd}`;
        const names = await readdir(directoryPath);
        names.sort();
        const cut = names.length > LIST_LIMIT_ITEMS;
        const selected = names.slice(0, LIST_LIMIT_ITEMS);
        const items: FileItem[] = [];
        for (const name of selected) {
          const stats = await lstat(`${directoryPath}/${name}`);
          items.push({ name, kind: itemKind(stats), size: stats.size });
        }
        return success({ items, cut });
      } catch (error) {
        return failure("not_readable", `not_readable: ${path}`, errorText(error));
      } finally {
        await handle.close();
      }
    },
    "fs.write": async (rawParams) => {
      const params = rawParams as WriteParams;
      return await runRecordedChange(
        record,
        { op: params.op, method: "fs.write", params },
        async () => await examineWrite(roots, params),
        async () => await writeContents(roots, params),
      );
    },
  };
}
