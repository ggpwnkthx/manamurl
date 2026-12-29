import { failure, type Outcome, success } from "../../shared/outcome";
import type { SourceAddress } from "./source-address";

const NAME_NOT_VALID_MESSAGE = "A project name has 1 to 100 characters without control characters.";

const CONTROL_CHARACTER = /\p{Cc}/u;
const ALL_CONTROL_CHARACTERS = /\p{Cc}/gu;

function sourcePath(source: SourceAddress): string {
  if (source.kind === "directory") {
    return source.path;
  }
  const schemeEnd = source.address.indexOf("://");
  if (schemeEnd !== -1) {
    return source.address.slice(schemeEnd + 3);
  }
  const colon = source.address.indexOf(":");
  return colon === -1 ? source.address : source.address.slice(colon + 1);
}

function nameFromSource(source: SourceAddress): string {
  const parts = sourcePath(source)
    .split("/")
    .filter((part) => part !== "");
  const last = parts.at(-1) ?? "";
  const withoutControls = last.replace(ALL_CONTROL_CHARACTERS, "");
  const withoutSuffix = withoutControls.endsWith(".git")
    ? withoutControls.slice(0, -4)
    : withoutControls;
  return Array.from(withoutSuffix).slice(0, 96).join("");
}

export function chooseName(
  input: { fromPerson?: string; source: SourceAddress },
  used: readonly string[],
): Outcome<string, "name_in_use" | "name_not_valid"> {
  if (input.fromPerson !== undefined) {
    const name = input.fromPerson;
    if (name === "" || Array.from(name).length > 100 || CONTROL_CHARACTER.test(name)) {
      return failure("name_not_valid", NAME_NOT_VALID_MESSAGE);
    }
    if (used.includes(name)) {
      return failure("name_in_use", `A different project has the name ${name}.`);
    }
    return success(name);
  }

  const base = nameFromSource(input.source);
  if (base === "") {
    return failure("name_not_valid", NAME_NOT_VALID_MESSAGE);
  }
  if (!used.includes(base)) {
    return success(base);
  }
  let number = 2;
  while (used.includes(`${base}-${number}`)) {
    number += 1;
  }
  return success(`${base}-${number}`);
}
