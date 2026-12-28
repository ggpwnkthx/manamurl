import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { assertNever } from "../shared/bug";
import { failure, type Outcome, success } from "../shared/outcome";
import { runProgram } from "./run-program";

async function runGit(path: string, arguments_: string[]): Promise<Outcome<string, "git_failed">> {
  const result = await runProgram(["git", "-C", path, ...arguments_]);
  switch (result.kind) {
    case "success":
      if (result.value.exitCode !== 0) {
        return failure(
          "git_failed",
          `git ${arguments_.join(" ")} failed: ${result.value.stderr.trim()}`,
        );
      }
      return success(result.value.stdout.trim());
    case "failure":
      return failure("git_failed", result.message);
    case "unknown":
      return failure("git_failed", result.message);
    default:
      return assertNever(result);
  }
}

export async function makeGitRepository(
  files: Record<string, string>,
): Promise<Outcome<{ path: string; head: string }, "git_failed">> {
  const path = await mkdtemp(join(tmpdir(), "manamurl-git-"));
  const steps: Array<Array<string>> = [
    ["init", "-b", "main"],
    ["config", "user.name", "Manamurl Test"],
    ["config", "user.email", "test@example.invalid"],
  ];
  for (const step of steps) {
    const result = await runGit(path, step);
    if (result.kind !== "success") {
      return result;
    }
  }

  for (const [name, contents] of Object.entries(files)) {
    const filePath = join(path, name);
    await mkdir(dirname(filePath), { recursive: true });
    await writeFile(filePath, contents);
  }

  for (const step of [
    ["add", "-A"],
    ["commit", "-m", "Initial commit", "--allow-empty"],
  ]) {
    const result = await runGit(path, step);
    if (result.kind !== "success") {
      return result;
    }
  }

  const head = await runGit(path, ["rev-parse", "HEAD"]);
  switch (head.kind) {
    case "success":
      return success({ path, head: head.value });
    case "failure":
      return head;
    case "unknown":
      return failure("git_failed", head.message);
    default:
      return assertNever(head);
  }
}
