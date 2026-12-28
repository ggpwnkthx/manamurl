import { randomBytes } from "node:crypto";
import { chmod, mkdir, open, readFile, rename, unlink } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { ABSENT, type Found, failure, found, type Outcome, success } from "../../shared/outcome";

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

export async function writePrivateFile(
  path: string,
  data: string | Uint8Array,
): Promise<Outcome<true, "not_writable">> {
  const suffix = randomBytes(8).toString("hex");
  const temporaryPath = join(dirname(path), `${basename(path)}.${suffix}.tmp`);
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    handle = await open(temporaryPath, "wx", 0o600);
    await chmod(temporaryPath, 0o600);
    await handle.writeFile(data);
    await handle.sync();
    await handle.close();
    handle = undefined;
    await rename(temporaryPath, path);
    return success(true);
  } catch (error) {
    if (handle !== undefined) {
      await handle.close().catch(() => undefined);
    }
    await unlink(temporaryPath).catch(() => undefined);
    return failure("not_writable", errorText(error));
  }
}

export async function readPrivateFile(
  path: string,
): Promise<Outcome<Found<string>, "not_readable">> {
  try {
    const text = await readFile(path, "utf8");
    return success(found(text));
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return success(ABSENT);
    }
    return failure("not_readable", errorText(error));
  }
}

export async function makePrivateDirectory(path: string): Promise<Outcome<true, "not_writable">> {
  try {
    await mkdir(path, { recursive: true, mode: 0o700 });
    await chmod(path, 0o700);
    return success(true);
  } catch (error) {
    return failure("not_writable", errorText(error));
  }
}
