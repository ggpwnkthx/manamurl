import { constants } from "node:fs";
import { type FileHandle, open, readlink } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { failure, type Outcome, success } from "../shared/outcome";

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

function openError(error: unknown): Outcome<never, "absent" | "not_readable"> {
  const code = errorCode(error);
  if (code === "ENOENT" || code === "ENOTDIR") {
    return failure("absent", "The path does not exist.");
  }
  return failure("not_readable", "The path could not be read.", errorText(error));
}

function normalizeRoot(root: string): string {
  if (root.length > 1 && root.endsWith("/")) {
    return root.slice(0, -1);
  }
  return root;
}

function isInside(roots: readonly string[], realPath: string): boolean {
  for (const rawRoot of roots) {
    const root = normalizeRoot(rawRoot);
    if (realPath === root) {
      return true;
    }
    if (root === "/" ? realPath.startsWith("/") : realPath.startsWith(`${root}/`)) {
      return true;
    }
  }
  return false;
}

export async function openInside(
  roots: readonly string[],
  path: string,
  flags: number,
): Promise<
  Outcome<{ handle: FileHandle; realPath: string }, "outside" | "absent" | "not_readable">
> {
  if (!isAbsolute(path) || path.includes("\0")) {
    return failure("outside", "The path is outside the workspace.");
  }

  let handle: FileHandle;
  try {
    handle = await open(path, flags | constants.O_NONBLOCK);
  } catch (error) {
    return openError(error);
  }

  let realPath: string;
  try {
    realPath = await readlink(`/proc/self/fd/${handle.fd}`);
  } catch (error) {
    await handle.close();
    return openError(error);
  }

  if (!isInside(roots, realPath)) {
    await handle.close();
    return failure("outside", "The path is outside the workspace.");
  }

  return success({ handle, realPath });
}
