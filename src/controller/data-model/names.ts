import type { Outcome } from "../../shared/outcome";
import { failure, success } from "../../shared/outcome";

function convert(text: string): string {
  const replaced = text.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return replaced.slice(0, 40).replace(/^-+|-+$/g, "");
}

export function uniqueWorkspaceName(
  text: string,
  taken: ReadonlySet<string>,
): Outcome<string, "empty"> {
  const base = convert(text);
  if (base.length === 0) {
    return failure("empty", "the text has no letter and no digit for a name");
  }

  let candidate = base;
  let suffixNumber = 2;
  while (taken.has(candidate)) {
    const suffix = `-${suffixNumber}`;
    const cutBase = base.slice(0, 40 - suffix.length).replace(/-+$/, "");
    candidate = `${cutBase}${suffix}`;
    suffixNumber += 1;
  }
  return success(candidate);
}

export function taskNameFrom(input: string): Outcome<string, "empty"> {
  const name = convert(input);
  if (name.length === 0) {
    return failure("empty", "the task name has no letter and no digit");
  }
  return success(name);
}
