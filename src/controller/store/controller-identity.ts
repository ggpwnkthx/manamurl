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
  | { stop: "file_not_readable"; cause: string };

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
  if (!store.found) {
    return { use: file.value.item.controllerId, writeStore: true, writeFile: false };
  }
  if (store.item === file.value.item.controllerId) {
    return { use: store.item, writeStore: false, writeFile: false };
  }
  throw new Bug(
    `the store and the controller identity file have different controller identifiers: ${store.item} and ${file.value.item.controllerId}`,
  );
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
