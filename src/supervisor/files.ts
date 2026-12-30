import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { assertNever, Bug } from "../shared/bug";
import type { LinkHandlers } from "../shared/link/session";
import { failure, type Outcome, success } from "../shared/outcome";
import { openInside } from "./workspace-path";

export const READ_LIMIT_BYTES = 20971520; // LNK-33
const LIST_LIMIT_ITEMS = 5000; // LNK-34

type FileItem = {
  name: string;
  kind: "file" | "directory" | "link" | "other";
  size: number;
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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

export function fileHandlers(roots: readonly string[]): LinkHandlers {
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
  };
}
