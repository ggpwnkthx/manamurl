import { stat } from "node:fs/promises";
import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { failure, type Outcome, success } from "../../shared/outcome";
import { type GitRefusal, runGit } from "../git-flow/run-git";

export type SourceAddress = { kind: "directory"; path: string } | { kind: "git"; address: string };

const SOURCE_NOT_VALID_MESSAGE =
  "The source address must be a git address or the absolute path of a directory.";

const SCHEMES = ["http", "https", "ssh", "git"] as const;

function hasWhiteSpace(text: string): boolean {
  return /\s/.test(text);
}

function serverName(host: string): string {
  if (host.startsWith("[")) {
    const end = host.indexOf("]");
    return end === -1 ? host : host.slice(0, end + 1);
  }
  const colon = host.indexOf(":");
  return colon === -1 ? host : host.slice(0, colon);
}

function parseGitAddress(
  text: string,
): Outcome<SourceAddress, "source_not_valid" | "source_has_login"> | undefined {
  let scheme: (typeof SCHEMES)[number] | undefined;
  let prefix = "";
  for (const candidate of SCHEMES) {
    const candidatePrefix = `${candidate}://`;
    if (text.startsWith(candidatePrefix)) {
      scheme = candidate;
      prefix = candidatePrefix;
      break;
    }
  }
  if (scheme === undefined) {
    return undefined;
  }

  const rest = text.slice(prefix.length);
  if (rest === "" || hasWhiteSpace(rest)) {
    return failure("source_not_valid", SOURCE_NOT_VALID_MESSAGE);
  }
  const slash = rest.indexOf("/");
  const authority = slash === -1 ? rest : rest.slice(0, slash);
  const path = slash === -1 ? "" : rest.slice(slash);
  if (authority === "") {
    return failure("source_not_valid", SOURCE_NOT_VALID_MESSAGE);
  }
  const at = authority.lastIndexOf("@");
  const userInfo = at === -1 ? undefined : authority.slice(0, at);
  const host = at === -1 ? authority : authority.slice(at + 1);
  const pathFirstPart = path.replace(/^\/+/, "");
  if (
    host === "" ||
    userInfo?.startsWith("-") === true ||
    host.startsWith("-") ||
    pathFirstPart.startsWith("-")
  ) {
    return failure("source_not_valid", SOURCE_NOT_VALID_MESSAGE);
  }
  if ((scheme === "http" || scheme === "https") && userInfo !== undefined) {
    return failure(
      "source_has_login",
      `The address of ${scheme}://${serverName(host)} has a user name or a password. Remove it.`,
    );
  }
  return success({ kind: "git", address: text });
}

export function parseSource(
  text: string,
): Outcome<SourceAddress, "source_not_valid" | "source_has_login"> {
  if (text.startsWith("/") && !text.includes("\0") && !/[\r\n]/.test(text)) {
    return success({ kind: "directory", path: text });
  }

  const urlResult = parseGitAddress(text);
  if (urlResult !== undefined) {
    return urlResult;
  }

  const scp = /^([^@\s:]+)@([^@\s:]+):([^\s]+)$/.exec(text);
  if (scp !== null) {
    const [, user, host, path] = scp;
    if (
      user !== undefined &&
      host !== undefined &&
      path !== undefined &&
      !user.startsWith("-") &&
      !host.startsWith("-") &&
      !path.startsWith("-")
    ) {
      return success({ kind: "git", address: text });
    }
  }

  return failure("source_not_valid", SOURCE_NOT_VALID_MESSAGE);
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    const info = await stat(path);
    return info.isDirectory();
  } catch {
    return false;
  }
}

async function checkRepository(
  clock: Clock,
  path: string,
): Promise<Outcome<true, "no_repository" | GitRefusal>> {
  const result = await runGit(clock, {
    directory: path,
    args: ["rev-parse", "--show-toplevel"],
  });
  switch (result.kind) {
    case "success": {
      const directory = new TextDecoder().decode(result.value.stdout).trim();
      if (directory !== "") {
        return failure(
          "no_repository",
          `${path} is a part of the repository ${directory}. Use that path.`,
        );
      }
      return failure("no_repository", `${path} has no git repository.`);
    }
    case "failure":
    case "unknown":
      return failure("no_repository", `${path} has no git repository.`);
    default:
      return assertNever(result);
  }
}

export async function checkDirectory(
  clock: Clock,
  path: string,
): Promise<Outcome<true, "no_directory" | "no_repository" | GitRefusal>> {
  if (!(await isDirectory(path))) {
    return failure("no_directory", `There is no directory ${path}.`);
  }
  const result = await runGit(clock, { args: ["ls-remote", "--", path] });
  switch (result.kind) {
    case "success":
      return success(true);
    case "failure":
      if (result.reason === "git_refused") {
        return checkRepository(clock, path);
      }
      return result;
    case "unknown":
      return result;
    default:
      return assertNever(result);
  }
}
