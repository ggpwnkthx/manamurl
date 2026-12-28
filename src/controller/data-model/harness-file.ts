import { assertNever } from "../../shared/bug";
import { type HarnessDefinition, harnessDefinitionSchema } from "../../shared/harness-definition";
import { failure, type Outcome, success } from "../../shared/outcome";
import { readPrivateFile } from "./private-file";

export type HarnessFile = {
  definitions: HarnessDefinition[];
  refused: { item: string; element: string; cause: string }[];
};

function rawItemId(item: unknown): string | undefined {
  if (typeof item === "object" && item !== null && "id" in item && typeof item.id === "string") {
    return item.id;
  }
  return undefined;
}

function elementOf(issue: {
  readonly code: string;
  readonly path: readonly PropertyKey[];
  readonly message: string;
  readonly keys?: readonly string[];
}): string {
  if (issue.code === "unrecognized_keys") {
    return issue.keys?.[0] ?? "";
  }
  const first = issue.path[0];
  return typeof first === "string" ? first : "";
}

export async function readHarnessFile(
  path: string,
): Promise<Outcome<HarnessFile, "not_readable" | "not_a_list">> {
  const read = await readPrivateFile(path);
  switch (read.kind) {
    case "failure":
      return failure("not_readable", read.message);
    case "unknown":
      return failure("not_readable", read.message);
    case "success":
      break;
    default:
      return assertNever(read);
  }
  if (!read.value.found) {
    return success({ definitions: [], refused: [] });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(read.value.item);
  } catch {
    return failure("not_a_list", "harnesses.json does not contain a JSON list");
  }
  if (!Array.isArray(parsed)) {
    return failure("not_a_list", "harnesses.json does not contain a JSON list");
  }

  const definitions: HarnessDefinition[] = [];
  const refused: { item: string; element: string; cause: string }[] = [];
  const seen = new Set<string>();

  for (const [index, item] of parsed.entries()) {
    const label = rawItemId(item) ?? `item ${index + 1}`;
    const checked = harnessDefinitionSchema.safeParse(item);
    if (!checked.success) {
      const issue = checked.error.issues[0];
      if (issue === undefined) {
        refused.push({ item: label, element: "", cause: "invalid definition" });
      } else {
        refused.push({
          item: label,
          element: elementOf(issue),
          cause: issue.message,
        });
      }
      continue;
    }
    const definition = checked.data;
    if (seen.has(definition.id)) {
      refused.push({
        item: definition.id,
        element: "id",
        cause: "a different definition has this identifier",
      });
      continue;
    }
    seen.add(definition.id);
    definitions.push(definition);
  }

  return success({ definitions, refused });
}
