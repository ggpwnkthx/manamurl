import { constants } from "node:fs";
import { type FileHandle, lstat, open, readdir, rename, rmdir, unlink } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { assertNever, Bug } from "../shared/bug";
import { systemIdSource } from "../shared/id-source";
import type { RepositoryInit } from "../shared/link/catalog";
import { ABSENT, type Found, failure, found, type Outcome, success } from "../shared/outcome";
import { openInside } from "./workspace-path";

const GIT_FAILED_MESSAGE = "The repository could not be prepared.";
const FILES_WITHOUT_REPOSITORY_MESSAGE = "The workspace has files but no repository.";
const BAD_VALUE_MESSAGE = "A value starts with - or has a control character.";
const BASE_PATTERN = /^[0-9a-f]{40}$/;
const MARK_NAME = "manamurl-checkout-open";
const textEncoder = new TextEncoder();

type GitResult = {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
};

type OpenedDirectory = {
  readonly handle: FileHandle;
  readonly realPath: string;
};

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

function hasControlCharacter(value: string): boolean {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) {
      return true;
    }
  }
  return false;
}

function safeBaseText(base: string): string {
  let result = "";
  for (const character of base) {
    const code = character.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) {
      continue;
    }
    if (result.length === 64) {
      break;
    }
    result += character;
  }
  return result;
}

function validGitValue(value: string): boolean {
  return value.length > 0 && !value.startsWith("-") && !hasControlCharacter(value);
}

function gitEnvironment(): Record<string, string> {
  return {
    PATH: process.env.PATH ?? "",
    HOME: process.env.HOME ?? "",
    LC_ALL: "C",
    GIT_CONFIG_NOSYSTEM: "1",
  };
}

async function runGit(
  cwd: string,
  args: readonly string[],
  stdin?: string,
): Promise<Outcome<GitResult, "git_failed">> {
  let child: Bun.Subprocess<Bun.SpawnOptions.Writable, "pipe", "pipe">;
  try {
    child = Bun.spawn(["git", "-c", "core.hooksPath=/dev/null", ...args], {
      cwd,
      env: gitEnvironment(),
      stdin: stdin === undefined ? "ignore" : textEncoder.encode(stdin),
      stdout: "pipe",
      stderr: "pipe",
    });
  } catch (error) {
    return failure("git_failed", GIT_FAILED_MESSAGE, errorText(error));
  }
  try {
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    return success({ code, stdout, stderr });
  } catch (error) {
    return failure("git_failed", GIT_FAILED_MESSAGE, errorText(error));
  }
}

async function requireGit(
  cwd: string,
  args: readonly string[],
  stdin?: string,
): Promise<Outcome<string, "git_failed">> {
  const result = await runGit(cwd, args, stdin);
  switch (result.kind) {
    case "failure":
      return result;
    case "unknown":
      throw new Bug(result.message);
    case "success":
      if (result.value.code !== 0) {
        return failure("git_failed", GIT_FAILED_MESSAGE, result.value.stderr);
      }
      return success(result.value.stdout);
    default:
      return assertNever(result);
  }
}

async function openDirectory(path: string): Promise<Outcome<OpenedDirectory, "git_failed">> {
  const opened = await openInside([path], path, constants.O_RDONLY | constants.O_DIRECTORY);
  switch (opened.kind) {
    case "failure":
      return failure("git_failed", GIT_FAILED_MESSAGE, opened.externalText ?? opened.message);
    case "unknown":
      throw new Bug(opened.message);
    case "success":
      return success({ handle: opened.value.handle, realPath: opened.value.realPath });
    default:
      return assertNever(opened);
  }
}

async function lstatOrAbsent(
  path: string,
): Promise<Outcome<Awaited<ReturnType<typeof lstat>> | null, "git_failed">> {
  let caught: unknown;
  let stats: Awaited<ReturnType<typeof lstat>> | null = null;
  try {
    stats = await lstat(path);
  } catch (error) {
    caught = error;
  }
  if (caught !== undefined) {
    if (isAbsent(caught)) {
      return success(null);
    }
    return failure("git_failed", GIT_FAILED_MESSAGE, errorText(caught));
  }
  return success(stats);
}

async function closeQuietly(handle: FileHandle): Promise<void> {
  try {
    await handle.close();
  } catch (error) {
    void error;
  }
}

async function writeFileThroughDirectory(
  rootReal: string,
  rootPath: string,
  relativePath: string,
  contents: string,
): Promise<Outcome<true, "git_failed">> {
  const directory = dirname(relativePath);
  const name = basename(relativePath);
  const opened = await openInside(
    [rootReal],
    `${rootPath}/${directory}`,
    constants.O_RDONLY | constants.O_DIRECTORY,
  );
  switch (opened.kind) {
    case "failure":
      return failure("git_failed", GIT_FAILED_MESSAGE, opened.externalText ?? opened.message);
    case "unknown":
      throw new Bug(opened.message);
    case "success":
      break;
    default:
      return assertNever(opened);
  }

  const dirHandle = opened.value.handle;
  const dirPath = `/proc/self/fd/${dirHandle.fd}`;
  const tempPath = `${dirPath}/.${name}.manamurl-${systemIdSource.randomId(8)}`;
  const finalPath = `${dirPath}/${name}`;
  let tempCreated = false;
  let renamed = false;
  try {
    let tempHandle: FileHandle | undefined;
    try {
      tempHandle = await open(
        tempPath,
        constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL,
        0o644,
      );
      tempCreated = true;
      await tempHandle.writeFile(textEncoder.encode(contents));
      await tempHandle.sync();
    } catch (error) {
      return failure("git_failed", GIT_FAILED_MESSAGE, errorText(error));
    } finally {
      if (tempHandle !== undefined) {
        await closeQuietly(tempHandle);
      }
    }
    await rename(tempPath, finalPath);
    renamed = true;
    return success(true);
  } catch (error) {
    return failure("git_failed", GIT_FAILED_MESSAGE, errorText(error));
  } finally {
    if (tempCreated && !renamed) {
      try {
        await unlink(tempPath);
      } catch (error) {
        void error;
      }
    }
    await closeQuietly(dirHandle);
  }
}

async function removePath(path: string): Promise<Outcome<true, "git_failed">> {
  const stat = await lstatOrAbsent(path);
  switch (stat.kind) {
    case "failure":
      return stat;
    case "unknown":
      throw new Bug(stat.message);
    case "success": {
      const info = stat.value;
      if (info === null) {
        return success(true);
      }
      if (!info.isDirectory()) {
        let caught: unknown;
        try {
          await unlink(path);
        } catch (error) {
          caught = error;
        }
        if (caught !== undefined) {
          return failure("git_failed", GIT_FAILED_MESSAGE, errorText(caught));
        }
        return success(true);
      }
      let names: string[];
      try {
        names = await readdir(path);
      } catch (error) {
        return failure("git_failed", GIT_FAILED_MESSAGE, errorText(error));
      }
      for (const name of names) {
        const removed = await removePath(`${path}/${name}`);
        switch (removed.kind) {
          case "failure":
            return removed;
          case "unknown":
            throw new Bug(removed.message);
          case "success":
            break;
          default:
            return assertNever(removed);
        }
      }
      let caught: unknown;
      try {
        await rmdir(path);
      } catch (error) {
        caught = error;
      }
      if (caught !== undefined) {
        return failure("git_failed", GIT_FAILED_MESSAGE, errorText(caught));
      }
      return success(true);
    }
    default:
      return assertNever(stat);
  }
}

async function clearDirectory(path: string): Promise<Outcome<true, "git_failed">> {
  let names: string[];
  try {
    names = await readdir(path);
  } catch (error) {
    return failure("git_failed", GIT_FAILED_MESSAGE, errorText(error));
  }
  for (const name of names) {
    const removed = await removePath(`${path}/${name}`);
    switch (removed.kind) {
      case "failure":
        return removed;
      case "unknown":
        throw new Bug(removed.message);
      case "success":
        break;
      default:
        return assertNever(removed);
    }
  }
  return success(true);
}

async function configureRepository(
  rootReal: string,
  input: RepositoryInit,
): Promise<Outcome<true, "git_failed">> {
  const settings: [string, string][] = [
    ["manamurl.base", input.base],
    ["manamurl.main", input.mainBranch],
  ];
  if (input.authorName !== undefined) {
    settings.push(["user.name", input.authorName]);
  }
  if (input.authorEmail !== undefined) {
    settings.push(["user.email", input.authorEmail]);
  }
  for (const [key, value] of settings) {
    const set = await requireGit(rootReal, ["config", "--local", key, value]);
    switch (set.kind) {
      case "failure":
        return set;
      case "unknown":
        throw new Bug(set.message);
      case "success":
        break;
      default:
        return assertNever(set);
    }
  }
  return success(true);
}

async function copyReferences(
  rootReal: string,
  sourceReal: string,
): Promise<Outcome<true, "git_failed">> {
  const refs = await requireGit(rootReal, [
    `--git-dir=${sourceReal}`,
    "for-each-ref",
    "--format=%(refname)%00%(objectname)",
  ]);
  let output: string;
  switch (refs.kind) {
    case "failure":
      return refs;
    case "unknown":
      throw new Bug(refs.message);
    case "success":
      output = refs.value;
      break;
    default:
      return assertNever(refs);
  }

  let stdin = "";
  for (const line of output.split("\n")) {
    if (line.length === 0) {
      continue;
    }
    const separator = line.indexOf("\0");
    if (separator < 0) {
      return failure("git_failed", GIT_FAILED_MESSAGE, "The references could not be read.");
    }
    const refname = line.slice(0, separator);
    const object = line.slice(separator + 1);
    if (refname.startsWith("refs/heads/")) {
      const branch = refname.slice("refs/heads/".length);
      stdin += `update refs/remotes/origin/${branch} ${object}\n`;
    } else if (refname.startsWith("refs/tags/")) {
      stdin += `update ${refname} ${object}\n`;
    }
  }
  if (stdin.length === 0) {
    return success(true);
  }
  const updated = await requireGit(rootReal, ["update-ref", "--stdin"], stdin);
  switch (updated.kind) {
    case "failure":
      return updated;
    case "unknown":
      throw new Bug(updated.message);
    case "success":
      return success(true);
    default:
      return assertNever(updated);
  }
}

async function initializeRepository(
  rootDirectory: OpenedDirectory,
  sourceDirectory: OpenedDirectory,
  input: RepositoryInit,
): Promise<Outcome<{ head: string; made: boolean }, "base_absent" | "git_failed">> {
  const rootReal = rootDirectory.realPath;
  const rootPath = `/proc/self/fd/${rootDirectory.handle.fd}`;
  const gitPath = `${rootPath}/.git`;
  const markPath = `${gitPath}/${MARK_NAME}`;

  const gitEntry = await lstatOrAbsent(gitPath);
  switch (gitEntry.kind) {
    case "failure":
      return gitEntry;
    case "unknown":
      throw new Bug(gitEntry.message);
    case "success": {
      const info = gitEntry.value;
      if (info !== null) {
        if (!info.isDirectory()) {
          return failure("git_failed", GIT_FAILED_MESSAGE, "The .git entry is not a directory.");
        }
        const markEntry = await lstatOrAbsent(markPath);
        switch (markEntry.kind) {
          case "failure":
            return markEntry;
          case "unknown":
            throw new Bug(markEntry.message);
          case "success":
            if (markEntry.value === null) {
              const head = await requireGit(rootReal, ["rev-parse", "HEAD"]);
              switch (head.kind) {
                case "failure":
                  return head;
                case "unknown":
                  throw new Bug(head.message);
                case "success":
                  return success({ head: head.value.trim(), made: false });
                default:
                  return assertNever(head);
              }
            }
            break;
          default:
            return assertNever(markEntry);
        }
        const cleared = await clearDirectory(rootPath);
        switch (cleared.kind) {
          case "failure":
            return cleared;
          case "unknown":
            throw new Bug(cleared.message);
          case "success":
            break;
          default:
            return assertNever(cleared);
        }
      }
      break;
    }
    default:
      return assertNever(gitEntry);
  }

  if (gitEntry.kind === "success" && gitEntry.value === null) {
    let names: string[];
    try {
      names = await readdir(rootPath);
    } catch (error) {
      return failure("git_failed", GIT_FAILED_MESSAGE, errorText(error));
    }
    if (names.length > 0) {
      return failure("git_failed", FILES_WITHOUT_REPOSITORY_MESSAGE);
    }
  }

  const initialized = await requireGit(rootReal, ["init"]);
  switch (initialized.kind) {
    case "failure":
      return initialized;
    case "unknown":
      throw new Bug(initialized.message);
    case "success":
      break;
    default:
      return assertNever(initialized);
  }

  const marked = await writeFileThroughDirectory(rootReal, rootPath, `.git/${MARK_NAME}`, "");
  switch (marked.kind) {
    case "failure":
      return marked;
    case "unknown":
      throw new Bug(marked.message);
    case "success":
      break;
    default:
      return assertNever(marked);
  }

  const alternates = await writeFileThroughDirectory(
    rootReal,
    rootPath,
    ".git/objects/info/alternates",
    `${sourceDirectory.realPath}/objects\n`,
  );
  switch (alternates.kind) {
    case "failure":
      return alternates;
    case "unknown":
      throw new Bug(alternates.message);
    case "success":
      break;
    default:
      return assertNever(alternates);
  }

  const copied = await copyReferences(rootReal, sourceDirectory.realPath);
  switch (copied.kind) {
    case "failure":
      return copied;
    case "unknown":
      throw new Bug(copied.message);
    case "success":
      break;
    default:
      return assertNever(copied);
  }

  const baseCheck = await runGit(rootReal, ["cat-file", "-e", `${input.base}^{commit}`]);
  switch (baseCheck.kind) {
    case "failure":
      return baseCheck;
    case "unknown":
      throw new Bug(baseCheck.message);
    case "success":
      if (baseCheck.value.code !== 0) {
        return failure(
          "base_absent",
          `The base commit ${input.base} is not in the repository volume.`,
        );
      }
      break;
    default:
      return assertNever(baseCheck);
  }

  const checkout = await requireGit(rootReal, ["checkout", "-b", input.branch, input.base]);
  switch (checkout.kind) {
    case "failure":
      return checkout;
    case "unknown":
      throw new Bug(checkout.message);
    case "success":
      break;
    default:
      return assertNever(checkout);
  }

  const configured = await configureRepository(rootReal, input);
  switch (configured.kind) {
    case "failure":
      return configured;
    case "unknown":
      throw new Bug(configured.message);
    case "success":
      break;
    default:
      return assertNever(configured);
  }

  const headResult = await requireGit(rootReal, ["rev-parse", "HEAD"]);
  let head: string;
  switch (headResult.kind) {
    case "failure":
      return headResult;
    case "unknown":
      throw new Bug(headResult.message);
    case "success":
      head = headResult.value.trim();
      break;
    default:
      return assertNever(headResult);
  }

  let unlinkError: unknown;
  try {
    await unlink(markPath);
  } catch (error) {
    unlinkError = error;
  }
  if (unlinkError !== undefined) {
    return failure("git_failed", GIT_FAILED_MESSAGE, errorText(unlinkError));
  }

  return success({ head, made: true });
}

export async function initRepository(
  places: { root: string; source: string },
  input: RepositoryInit,
): Promise<Outcome<{ head: string; made: boolean }, "base_absent" | "git_failed">> {
  if (!BASE_PATTERN.test(input.base)) {
    return failure(
      "base_absent",
      `The base commit ${safeBaseText(input.base)} is not in the repository volume.`,
    );
  }
  const optionalValues = [input.authorName, input.authorEmail];
  if (
    !validGitValue(input.branch) ||
    !validGitValue(input.mainBranch) ||
    optionalValues.some((value) => value !== undefined && !validGitValue(value))
  ) {
    return failure("git_failed", GIT_FAILED_MESSAGE, BAD_VALUE_MESSAGE);
  }

  const openedRoot = await openDirectory(places.root);
  let rootDirectory: OpenedDirectory;
  switch (openedRoot.kind) {
    case "failure":
      return openedRoot;
    case "unknown":
      throw new Bug(openedRoot.message);
    case "success":
      rootDirectory = openedRoot.value;
      break;
    default:
      return assertNever(openedRoot);
  }

  const openedSource = await openDirectory(places.source);
  let sourceDirectory: OpenedDirectory | undefined;
  try {
    switch (openedSource.kind) {
      case "failure":
        return openedSource;
      case "unknown":
        throw new Bug(openedSource.message);
      case "success":
        sourceDirectory = openedSource.value;
        break;
      default:
        return assertNever(openedSource);
    }
    if (sourceDirectory === undefined) {
      throw new Bug("the source directory was not opened");
    }
    return await initializeRepository(rootDirectory, sourceDirectory, input);
  } finally {
    if (sourceDirectory !== undefined) {
      await closeQuietly(sourceDirectory.handle);
    }
    await closeQuietly(rootDirectory.handle);
  }
}

export async function examineRepositoryInit(places: {
  root: string;
}): Promise<Outcome<Found<{ head: string; made: false }>>> {
  const opened = await openInside(
    [places.root],
    places.root,
    constants.O_RDONLY | constants.O_DIRECTORY,
  );
  switch (opened.kind) {
    case "failure":
      if (opened.reason === "absent") {
        return success(ABSENT);
      }
      return failure("git_failed", GIT_FAILED_MESSAGE, opened.externalText ?? opened.message);
    case "unknown":
      throw new Bug(opened.message);
    case "success":
      break;
    default:
      return assertNever(opened);
  }

  const rootHandle = opened.value.handle;
  const rootReal = opened.value.realPath;
  const rootPath = `/proc/self/fd/${rootHandle.fd}`;
  try {
    const gitEntry = await lstatOrAbsent(`${rootPath}/.git`);
    switch (gitEntry.kind) {
      case "failure":
        return gitEntry;
      case "unknown":
        throw new Bug(gitEntry.message);
      case "success":
        if (gitEntry.value === null) {
          return success(ABSENT);
        }
        break;
      default:
        return assertNever(gitEntry);
    }
    const markEntry = await lstatOrAbsent(`${rootPath}/.git/${MARK_NAME}`);
    switch (markEntry.kind) {
      case "failure":
        return markEntry;
      case "unknown":
        throw new Bug(markEntry.message);
      case "success":
        if (markEntry.value !== null) {
          return success(ABSENT);
        }
        break;
      default:
        return assertNever(markEntry);
    }
    const head = await requireGit(rootReal, ["rev-parse", "HEAD"]);
    switch (head.kind) {
      case "failure":
        return head;
      case "unknown":
        throw new Bug(head.message);
      case "success":
        return success(found({ head: head.value.trim(), made: false }));
      default:
        return assertNever(head);
    }
  } finally {
    await closeQuietly(rootHandle);
  }
}
