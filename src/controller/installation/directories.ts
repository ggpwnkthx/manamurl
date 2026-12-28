import { chmodSync, mkdirSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { Bug } from "../../shared/bug";
import { failure, type Outcome, success } from "../../shared/outcome";

export type ManamurlDirectories = {
  config: string;
  state: string;
  data: string;
  controlSockets: string;
};

type DirectoryFailure = "not_a_directory" | "no_permission";

function hasValue(value: string | undefined): value is string {
  return value !== undefined && value !== "";
}

export function resolveDirectories(
  env: Record<string, string | undefined>,
  homeDir: string,
  tmpDir: string,
  userId: number,
): ManamurlDirectories {
  const runtimeDir = env.XDG_RUNTIME_DIR;
  const controlSockets = hasValue(runtimeDir)
    ? join(runtimeDir, "manamurl")
    : join(tmpDir, `manamurl-${userId}`);

  const manamurlHome = env.MANAMURL_HOME;
  if (hasValue(manamurlHome)) {
    return {
      config: join(manamurlHome, "config"),
      state: join(manamurlHome, "state"),
      data: join(manamurlHome, "data"),
      controlSockets,
    };
  }

  const configHome = hasValue(env.XDG_CONFIG_HOME) ? env.XDG_CONFIG_HOME : join(homeDir, ".config");
  const stateHome = hasValue(env.XDG_STATE_HOME)
    ? env.XDG_STATE_HOME
    : join(homeDir, ".local", "state");
  const dataHome = hasValue(env.XDG_DATA_HOME)
    ? env.XDG_DATA_HOME
    : join(homeDir, ".local", "share");

  return {
    config: join(configHome, "manamurl"),
    state: join(stateHome, "manamurl"),
    data: join(dataHome, "manamurl"),
    controlSockets,
  };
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

function mapDirectoryError(error: unknown, path: string): Outcome<never, DirectoryFailure> {
  const code = errorCode(error);
  if (code === "EACCES" || code === "EPERM") {
    return failure("no_permission", `No permission to make ${path}.`);
  }
  if (code === "ENOTDIR" || code === "EEXIST") {
    return failure("not_a_directory", `${path} is not a directory.`);
  }
  throw new Bug(`cannot make ${path}: ${String(error)}`);
}

function ensureDirectory(path: string): Outcome<true, DirectoryFailure> {
  const parent = dirname(path);
  if (parent !== path) {
    const parentResult = ensureDirectory(parent);
    if (parentResult.kind !== "success") {
      return parentResult;
    }
  }

  let stats: ReturnType<typeof statSync>;
  try {
    stats = statSync(path);
  } catch (error) {
    const code = errorCode(error);
    if (code === "ENOENT") {
      try {
        mkdirSync(path, { mode: 0o700 });
        chmodSync(path, 0o700);
        return success(true);
      } catch (makeError) {
        return mapDirectoryError(makeError, path);
      }
    }
    if (code === "EACCES" || code === "EPERM") {
      return failure("no_permission", `No permission to make ${path}.`);
    }
    if (code === "ENOTDIR") {
      return failure("not_a_directory", `${path} is not a directory.`);
    }
    throw new Bug(`cannot examine ${path}: ${String(error)}`);
  }

  if (!stats.isDirectory()) {
    return failure("not_a_directory", `${path} is not a directory.`);
  }
  return success(true);
}

export async function makeDirectories(
  dirs: ManamurlDirectories,
): Promise<Outcome<ManamurlDirectories, DirectoryFailure>> {
  const paths = [dirs.config, dirs.state, dirs.data, dirs.controlSockets];
  for (const path of paths) {
    const result = ensureDirectory(path);
    if (result.kind !== "success") {
      return result;
    }
  }
  return success(dirs);
}

export function pathInside(base: string, ...parts: string[]): Outcome<string, "outside"> {
  const resolvedBase = resolve(base);
  const candidate = resolve(resolvedBase, ...parts);
  const rel = relative(resolvedBase, candidate);
  if (rel === "" || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    return failure("outside", `The path is outside ${base}.`);
  }
  return success(candidate);
}
