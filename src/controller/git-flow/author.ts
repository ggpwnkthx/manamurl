import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { runGit } from "./run-git";

async function readValue(clock: Clock, key: string): Promise<string | undefined> {
  const result = await runGit(clock, {
    args: ["config", "--get", "--default", "", key],
  });
  switch (result.kind) {
    case "success": {
      const value = new TextDecoder().decode(result.value.stdout).trim();
      return value === "" ? undefined : value;
    }
    case "failure":
    case "unknown":
      return undefined;
    default:
      return assertNever(result);
  }
}

export async function readAuthor(
  clock: Clock,
): Promise<{ authorName?: string; authorEmail?: string }> {
  const authorName = await readValue(clock, "user.name");
  const authorEmail = await readValue(clock, "user.email");
  return {
    ...(authorName === undefined ? {} : { authorName }),
    ...(authorEmail === undefined ? {} : { authorEmail }),
  };
}
