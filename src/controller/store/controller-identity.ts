import { hostname } from "node:os";
import { z } from "zod";
import { assertNever, Bug } from "../../shared/bug";
import { ABSENT, type Found, failure, found, type Outcome, success } from "../../shared/outcome";
import { controllerIdentityKind } from "../../shared/records/hosts";
import { controllerFiles } from "../data-model/controller-files";
import { readPrivateFile, writePrivateFile } from "../data-model/private-file";
import type { ManamurlDirectories } from "../installation/directories";
import type { Store } from "./store";

const identityFileSchema = z.strictObject({
  controllerId: z.string(),
  machine: z.string(),
  stateDirectory: z.string(),
});

export type IdentityFile = z.infer<typeof identityFileSchema>;

export type IdentityDecision =
  | { use: string; writeStore: boolean; writeFile: boolean }
  | { stop: "file_not_readable" | "identifiers_differ" | "copied"; cause: string };

export async function readIdentityFile(
  dirs: ManamurlDirectories,
): Promise<Outcome<Found<IdentityFile>, "not_readable">> {
  const read = await readPrivateFile(controllerFiles(dirs).controllerIdentity);
  switch (read.kind) {
    case "failure":
    case "unknown":
      return failure("not_readable", read.message);
    case "success":
      break;
    default:
      return assertNever(read);
  }
  if (!read.value.found) {
    return success(ABSENT);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(read.value.item);
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    return failure("not_readable", `the controller identity file is not JSON: ${cause}`);
  }
  const checked = identityFileSchema.safeParse(parsed);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    return failure(
      "not_readable",
      `the controller identity file is not correct: ${issue?.message ?? "invalid value"}`,
    );
  }
  return success(found(checked.data));
}

export async function writeIdentityFile(
  dirs: ManamurlDirectories,
  identity: IdentityFile,
): Promise<Outcome<true, "not_writable">> {
  return writePrivateFile(controllerFiles(dirs).controllerIdentity, JSON.stringify(identity));
}

export function decideIdentity(
  store: Found<string>,
  file: Outcome<Found<IdentityFile>>,
  newId: () => string,
  present: { machine: string; stateDirectory: string },
): IdentityDecision {
  switch (file.kind) {
    case "failure":
    case "unknown":
      return { stop: "file_not_readable", cause: file.message };
    case "success":
      break;
    default:
      return assertNever(file);
  }
  if (!file.value.found) {
    if (store.found) {
      return { use: store.item, writeStore: false, writeFile: true };
    }
    return { use: newId(), writeStore: true, writeFile: true };
  }
  const identity = file.value.item;
  if (store.found && store.item !== identity.controllerId) {
    return {
      stop: "identifiers_differ",
      cause: `${store.item} and ${identity.controllerId}`,
    };
  }
  const differences: string[] = [];
  if (identity.machine !== present.machine) {
    differences.push("different machine");
  }
  if (identity.stateDirectory !== present.stateDirectory) {
    differences.push(
      `different state directory: ${identity.stateDirectory} and ${present.stateDirectory}`,
    );
  }
  if (differences.length > 0) {
    return { stop: "copied", cause: differences.join("; ") };
  }
  if (!store.found) {
    return { use: identity.controllerId, writeStore: true, writeFile: false };
  }
  return { use: store.item, writeStore: false, writeFile: false };
}

export function ownIdentity(store: Store): { controllerId: string; controllerName: string } {
  const stored = store.get(controllerIdentityKind, ["controller"]);
  if (!stored.found) {
    throw new Bug("the store has no controller identity");
  }
  return {
    controllerId: stored.item.controllerId,
    controllerName: [...hostname()].slice(0, 100).join(""),
  };
}
