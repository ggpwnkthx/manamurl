import { chmod, mkdir, readdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { StoredCustomImage } from "../../shared/custom-image";
import { DEFAULT_GLOBAL_SETTINGS } from "../../shared/global-settings";
import type { IdSource } from "../../shared/id-source";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { checkSettings, type KnownValues } from "../../shared/project-settings";
import { newShortId } from "../../shared/records/identifiers";
import { type ActionCaller, onlyPerson } from "../caller";
import { controllerFiles } from "../data-model/controller-files";
import type { EngineRefusal } from "../engine-results/classify";
import type { EngineAccess } from "../engine-results/engine";
import { listBranches, makeMirror, readOrigin } from "../git-flow/mirror";
import type { Refresher } from "../git-flow/refresh";
import type { GitRefusal } from "../git-flow/run-git";
import { requestCustomImage } from "../images/custom-image";
import type { ManamurlDirectories } from "../installation/directories";
import type { Store } from "../store/store";
import { changeSource } from "./change-source";
import { chooseName } from "./project-name";
import type { ProjectInput, ProjectRecords, StoredProject } from "./project-records";
import { findSettingProblems, type SettingProblem } from "./setting-problems";
import { checkDirectory, parseSource } from "./source-address";

export type AddRefusal =
  | GitRefusal
  | "person_only"
  | "source_not_valid"
  | "source_has_login"
  | "no_directory"
  | "no_repository"
  | "name_in_use"
  | "name_not_valid"
  | "no_commit"
  | "main_branch_needed"
  | "main_branch_absent"
  | "not_saved";

export type SetRefusal =
  | GitRefusal
  | EngineRefusal
  | "person_only"
  | "not_found"
  | "not_permitted"
  | "name_in_use"
  | "main_branch_needed"
  | "no_digest"
  | "host_not_online"
  | "not_saved";

export type ProjectPreview = {
  name: string;
  branches: string[];
  fromDirectory: boolean;
  allowlist: string[];
};

export type ProjectServiceDeps = {
  records: ProjectRecords;
  store: Store;
  directories: ManamurlDirectories;
  clock: Clock;
  ids: IdSource;
  hostIds: () => readonly string[];
  engineOf: (hostId: string) => Outcome<EngineAccess, "host_not_online">;
  refresher: Refresher;
  harnessDestinations: () => readonly string[];
};

export interface ProjectService {
  add(
    caller: ActionCaller,
    input: {
      source: string;
      name?: string;
      mainBranch?: string;
      settings?: Record<string, unknown>;
    },
    signal?: AbortSignal,
  ): Promise<Outcome<StoredProject, AddRefusal | "not_permitted">>;
  set(
    caller: ActionCaller,
    projectId: string,
    values: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<Outcome<StoredProject, SetRefusal>>;
  setSource(
    caller: ActionCaller,
    projectId: string,
    source: string,
    signal?: AbortSignal,
  ): Promise<
    Outcome<StoredProject, AddRefusal | "not_found" | "record_not_readable" | "base_commit_absent">
  >;
  updateImage(
    caller: ActionCaller,
    projectId: string,
    signal?: AbortSignal,
  ): Promise<Outcome<StoredProject, SetRefusal | "no_custom_image">>;
  knownValues(projectId: string): Promise<Outcome<KnownValues, GitRefusal | "not_found">>;
  problems(projectId: string): Promise<Outcome<SettingProblem[], GitRefusal | "not_found">>;
  preview(source: string, signal?: AbortSignal): Promise<Outcome<ProjectPreview, AddRefusal>>;
}

export const CHANGING_METHODS = {
  add: true,
  set: true,
  setSource: true,
  updateImage: true,
  knownValues: false,
  problems: false,
  preview: false,
} satisfies Record<keyof ProjectService, boolean>;

export function createProjectService(deps: ProjectServiceDeps): ProjectService {
  async function knownValues(
    projectId: string,
  ): Promise<Outcome<KnownValues, GitRefusal | "not_found">> {
    const project = deps.records.get(projectId);
    if (!project.found) {
      return failure("not_found", `There is no project ${projectId}.`);
    }
    const branches = await listBranches(
      deps.clock,
      controllerFiles(deps.directories).mirror(projectId),
    );
    if (branches.kind !== "success") {
      return branches;
    }
    const harness =
      typeof project.item.settings.harness === "string" ? project.item.settings.harness : "claude";
    return success({
      harness,
      hosts: new Set(deps.hostIds()),
      branches: new Set(branches.value.map((branch) => branch.name)),
      harnesses: new Set(["claude"]),
      modelPermitted: () => true,
    });
  }

  async function add(
    caller: ActionCaller,
    input: {
      source: string;
      name?: string;
      mainBranch?: string;
      settings?: Record<string, unknown>;
    },
    signal?: AbortSignal,
  ): Promise<Outcome<StoredProject, AddRefusal | "not_permitted">> {
    const person = onlyPerson(caller, "add a project");
    if (person.kind !== "success") {
      return person;
    }

    const parsed = parseSource(input.source);
    if (parsed.kind !== "success") {
      return parsed;
    }
    const source = parsed.value;

    if (source.kind === "directory") {
      const checked = await checkDirectory(deps.clock, source.path);
      if (checked.kind !== "success") {
        return checked;
      }
    }

    const nameInput = {
      source,
      ...(input.name === undefined ? {} : { fromPerson: input.name }),
    };
    const chosen = chooseName(
      nameInput,
      deps.records.list().map((project) => project.name),
    );
    if (chosen.kind !== "success") {
      return chosen;
    }

    const address = source.kind === "directory" ? source.path : source.address;
    const originResult = await readOrigin(deps.clock, address, signal);
    if (originResult.kind !== "success") {
      return originResult;
    }
    const origin = originResult.value;

    if (origin.branches.length === 0) {
      return failure(
        "no_commit",
        "The repository has no commit. Make the first commit, then add the project again.",
      );
    }

    const branchList = origin.branches.join(", ");
    let mainBranch: string;
    if (input.mainBranch !== undefined) {
      if (!origin.branches.includes(input.mainBranch)) {
        return failure(
          "main_branch_absent",
          `The origin has no branch ${input.mainBranch}. Its branches: ${branchList}.`,
        );
      }
      mainBranch = input.mainBranch;
    } else if (!origin.defaultBranch.found) {
      return failure(
        "main_branch_needed",
        `The origin has no default branch. Select the main branch: ${branchList}.`,
      );
    } else {
      mainBranch = origin.defaultBranch.item;
    }

    const forbiddenLines: string[] = [];
    const allowedSettings: Record<string, unknown> = { ...(input.settings ?? {}) };
    if (Object.hasOwn(allowedSettings, "name")) {
      forbiddenLines.push("name: there is no such setting.");
      delete allowedSettings.name;
    }
    if (Object.hasOwn(allowedSettings, "mainBranch")) {
      forbiddenLines.push("mainBranch: there is no such setting.");
      delete allowedSettings.mainBranch;
    }
    const knownAdd: KnownValues = {
      harness: "claude",
      hosts: new Set(deps.hostIds()),
      branches: new Set(origin.branches),
      harnesses: new Set(["claude"]),
      modelPermitted: () => true,
    };
    const checkedSettings = checkSettings(allowedSettings, knownAdd);
    if (checkedSettings.kind === "failure") {
      return failure("not_permitted", [...forbiddenLines, checkedSettings.message].join("\n"));
    }
    if (checkedSettings.kind === "unknown") {
      return checkedSettings;
    }
    if (forbiddenLines.length > 0) {
      return failure("not_permitted", forbiddenLines.join("\n"));
    }

    const id = newShortId(deps.ids);
    const mirror = controllerFiles(deps.directories).mirror(id);
    const mirrorParent = dirname(mirror);
    await mkdir(mirrorParent, { recursive: true, mode: 0o700 });
    await chmod(mirrorParent, 0o700);
    const refreshedAt = deps.clock.now();

    const mirrored = await makeMirror(deps.clock, mirror, address, signal);
    if (mirrored.kind !== "success") {
      return mirrored;
    }

    const saved = await deps.records.add(id, (names) => {
      const named = chooseName(nameInput, names);
      if (named.kind !== "success") {
        return named;
      }
      const settings: Record<string, unknown> = { ...checkedSettings.value.set, mainBranch };
      const record: ProjectInput = {
        name: named.value,
        source: input.source,
        settings,
        approvedAddresses: [],
        refreshedAt,
      };
      return success(record);
    });

    switch (saved.kind) {
      case "success":
        return success(saved.value);
      case "failure":
        await rm(mirror, { recursive: true, force: true });
        if (saved.reason === "name_in_use") {
          return failure("name_in_use", saved.message, saved.externalText);
        }
        return failure("not_saved", saved.message);
      case "unknown":
        await rm(mirror, { recursive: true, force: true });
        return unknown(saved.cause, saved.message, saved.externalText);
      default:
        return assertNever(saved);
    }
  }

  async function set(
    caller: ActionCaller,
    projectId: string,
    values: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<Outcome<StoredProject, SetRefusal>> {
    const person = onlyPerson(caller, "change project settings");
    if (person.kind !== "success") {
      return person;
    }

    const project = deps.records.get(projectId);
    if (!project.found) {
      return failure("not_found", `There is no project ${projectId}.`);
    }

    const known = await knownValues(projectId);
    if (known.kind !== "success") {
      return known;
    }
    if (Object.hasOwn(values, "source")) {
      return failure("not_permitted", "Source address (--source): use setSource for this value.");
    }
    const checked = checkSettings(values, known.value);
    if (checked.kind !== "success") {
      return checked;
    }

    let defaultMainBranch: string | undefined;
    if (checked.value.useDefault.includes("mainBranch")) {
      const originResult = await readOrigin(deps.clock, project.item.source, signal);
      if (originResult.kind !== "success") {
        return originResult;
      }
      const origin = originResult.value;
      if (!origin.defaultBranch.found) {
        return failure(
          "main_branch_needed",
          `The origin has no default branch. Select the main branch: ${origin.branches.join(", ")}.`,
        );
      }
      defaultMainBranch = origin.defaultBranch.item;
    }

    let requestedImage: { image: string; result: StoredCustomImage } | undefined;
    if (Object.hasOwn(checked.value.set, "image")) {
      const image = checked.value.set.image;
      if (typeof image !== "string") {
        throw new Bug("checkSettings accepted an image that is not a string");
      }
      let host = "local";
      if (typeof checked.value.set.host === "string") {
        host = checked.value.set.host;
      } else if (!checked.value.useDefault.includes("host")) {
        const storedHost = project.item.settings.host;
        if (typeof storedHost === "string") {
          host = storedHost;
        }
      }
      const engine = deps.engineOf(host);
      if (engine.kind !== "success") {
        return engine;
      }
      const gotImage = await requestCustomImage(engine.value, image, deps.clock, signal);
      if (gotImage.kind !== "success") {
        return gotImage;
      }
      requestedImage = { image, result: gotImage.value };
    }

    const saved = await deps.records.update(projectId, (old, otherNames) => {
      const nextSettings: Record<string, unknown> = { ...old.settings };
      const presentHarness =
        typeof old.settings.harness === "string" ? old.settings.harness : "claude";
      let nextName = old.name;
      for (const [key, value] of Object.entries(checked.value.set)) {
        if (key === "name") {
          if (typeof value !== "string") {
            throw new Bug("checkSettings accepted a name that is not a string");
          }
          if (otherNames.includes(value)) {
            return failure("name_in_use", `A different project has the name ${value}.`);
          }
          nextName = value;
        } else {
          nextSettings[key] = value;
        }
      }
      for (const key of checked.value.useDefault) {
        if (key !== "mainBranch") {
          delete nextSettings[key];
        }
      }
      if (
        typeof checked.value.set.harness === "string" &&
        checked.value.set.harness !== presentHarness &&
        !Object.hasOwn(checked.value.set, "model")
      ) {
        delete nextSettings.model;
      }
      if (defaultMainBranch !== undefined) {
        nextSettings.mainBranch = defaultMainBranch;
      }
      const nextRecord = { ...old, name: nextName, settings: nextSettings };
      if (requestedImage !== undefined) {
        nextSettings.image = requestedImage.image;
        nextRecord.imageDigest = requestedImage.result.digest;
        nextRecord.imageDigestAt = requestedImage.result.at;
      }
      if (checked.value.useDefault.includes("image")) {
        delete nextRecord.imageDigest;
        delete nextRecord.imageDigestAt;
      }
      return success(nextRecord);
    });

    switch (saved.kind) {
      case "success":
        return success(saved.value);
      case "failure":
        if (saved.reason === "name_in_use" || saved.reason === "not_found") {
          return failure(saved.reason, saved.message, saved.externalText);
        }
        return failure("not_saved", saved.message);
      case "unknown":
        return unknown(saved.cause, saved.message, saved.externalText);
      default:
        return assertNever(saved);
    }
  }

  async function setSource(
    caller: ActionCaller,
    projectId: string,
    source: string,
    signal?: AbortSignal,
  ): Promise<
    Outcome<StoredProject, AddRefusal | "not_found" | "record_not_readable" | "base_commit_absent">
  > {
    const person = onlyPerson(caller, "change the source address");
    if (person.kind !== "success") {
      return person;
    }
    return changeSource(deps, projectId, source, signal);
  }

  async function updateImage(
    caller: ActionCaller,
    projectId: string,
    signal?: AbortSignal,
  ): Promise<Outcome<StoredProject, SetRefusal | "no_custom_image">> {
    const person = onlyPerson(caller, "update the custom image");
    if (person.kind !== "success") {
      return person;
    }
    const project = deps.records.get(projectId);
    if (!project.found) {
      return failure("not_found", `There is no project ${projectId}.`);
    }
    const image = project.item.settings.image;
    if (typeof image !== "string") {
      return failure("no_custom_image", "The project has no custom image.");
    }
    const storedHost = project.item.settings.host;
    const host = typeof storedHost === "string" ? storedHost : "local";
    const engine = deps.engineOf(host);
    if (engine.kind !== "success") {
      return engine;
    }
    const gotImage = await requestCustomImage(engine.value, image, deps.clock, signal);
    if (gotImage.kind !== "success") {
      return gotImage;
    }
    const saved = await deps.records.update(projectId, (old) =>
      success({
        ...old,
        imageDigest: gotImage.value.digest,
        imageDigestAt: gotImage.value.at,
      }),
    );
    switch (saved.kind) {
      case "success":
        return success(saved.value);
      case "failure":
        if (saved.reason === "not_found") {
          return failure(saved.reason, saved.message, saved.externalText);
        }
        return failure("not_saved", saved.message);
      case "unknown":
        return unknown(saved.cause, saved.message, saved.externalText);
      default:
        return assertNever(saved);
    }
  }

  async function problems(
    projectId: string,
  ): Promise<Outcome<SettingProblem[], GitRefusal | "not_found">> {
    const known = await knownValues(projectId);
    if (known.kind !== "success") {
      return known;
    }
    const project = deps.records.get(projectId);
    if (!project.found) {
      return failure("not_found", `There is no project ${projectId}.`);
    }
    return success(findSettingProblems(project.item, known.value));
  }

  async function preview(
    source: string,
    signal?: AbortSignal,
  ): Promise<Outcome<ProjectPreview, AddRefusal>> {
    const parsed = parseSource(source);
    if (parsed.kind !== "success") {
      return parsed;
    }
    const address = parsed.value;

    if (address.kind === "directory") {
      const checked = await checkDirectory(deps.clock, address.path);
      if (checked.kind !== "success") {
        return checked;
      }
    }

    const chosen = chooseName(
      { source: address },
      deps.records.list().map((project) => project.name),
    );
    if (chosen.kind !== "success") {
      return chosen;
    }

    const target = address.kind === "directory" ? address.path : address.address;
    const originResult = await readOrigin(deps.clock, target, signal);
    if (originResult.kind !== "success") {
      return originResult;
    }
    const origin = originResult.value;
    if (origin.branches.length === 0) {
      return failure(
        "no_commit",
        "The repository has no commit. Make the first commit, then add the project again.",
      );
    }

    const allowlist: string[] = [];
    for (const name of [...deps.harnessDestinations(), ...DEFAULT_GLOBAL_SETTINGS.allow]) {
      if (!allowlist.includes(name)) {
        allowlist.push(name);
      }
    }

    return success({
      name: chosen.value,
      branches: origin.branches,
      fromDirectory: address.kind === "directory",
      allowlist,
    });
  }

  return { add, set, setSource, updateImage, knownValues, problems, preview };
}

export async function removeUnfinishedMirrors(directories: ManamurlDirectories): Promise<void> {
  const parent = dirname(controllerFiles(directories).mirror("placeholder"));
  let entries: string[];
  try {
    entries = await readdir(parent);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
      return;
    }
    throw error;
  }
  for (const entry of entries) {
    if (entry.endsWith(".new") || entry.endsWith(".check")) {
      await rm(join(parent, entry), { recursive: true, force: true });
    }
  }
}
