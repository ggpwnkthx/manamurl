import { existsSync } from "node:fs";
import { assertNever } from "../../shared/bug";
import { makeError } from "../../shared/errors/error-message";
import { failure, type Outcome, success } from "../../shared/outcome";
import { workspaceKind } from "../../shared/records/projects";
import { controllerFiles } from "../data-model/controller-files";
import { readLabelData } from "../data-model/label-data";
import { workspaceNames } from "../data-model/object-names";
import { newRequestId } from "../diagnostics/request-errors";
import { makeMirror } from "../git-flow/mirror";
import { keepBase } from "../git-flow/workspace-refs";
import { HARNESS_NAMES } from "../lifecycle/adoption";
import type { LifecycleDeps } from "../lifecycle/start";
import { updateWorkspace } from "../lifecycle/transitions";

export function publicationAfterRecovery(value: unknown): "ask" | "deny" {
  return value === "deny" ? "deny" : "ask";
}

function containerLabels(item: unknown): Record<string, string> | undefined {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return undefined;
  }
  const report = item as Record<string, unknown>;
  let raw: unknown = report.Labels;
  const config = report.Config;
  if (typeof config === "object" && config !== null && !Array.isArray(config)) {
    raw = (config as Record<string, unknown>).Labels;
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return undefined;
  }
  const labels: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== "string") {
      return undefined;
    }
    labels[key] = value;
  }
  return labels;
}

function originUnavailable(
  deps: LifecycleDeps,
  projectId: string,
  message: string,
  cause: "failure" | "unknown",
): Outcome<true, "origin_not_available"> {
  const what = `The origin of project ${projectId} did not give an answer.`;
  deps.problems.raise(
    `project:${projectId}`,
    makeError({
      code: "origin-no-answer",
      outcome: cause === "failure" ? "failure" : "not known",
      what,
      cause: cause === "failure" ? { known: true, text: message } : { known: false },
      next: "The next refresh tries again.",
      request: newRequestId(deps.ids),
    }),
  );
  return failure("origin_not_available", what);
}

export async function recoverRecords(
  deps: LifecycleDeps,
  workspaceId: string,
): Promise<Outcome<true, "label_data" | "origin_not_available">> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    return failure("label_data", `There is no workspace ${workspaceId}.`);
  }
  const hostResult = deps.hostOf(stored.item.hostId);
  switch (hostResult.kind) {
    case "failure":
      return failure("label_data", hostResult.message);
    case "unknown":
      return failure("label_data", hostResult.message);
    case "success":
      break;
    default:
      return assertNever(hostResult);
  }
  const host = hostResult.value;
  const main = workspaceNames(workspaceId).main;
  const inspected = await host.engine.inspect("container", main);
  let labels: Record<string, string> | undefined;
  switch (inspected.kind) {
    case "failure":
      return failure("label_data", inspected.message);
    case "unknown":
      return failure("label_data", inspected.message);
    case "success":
      if (!inspected.value.found) {
        return failure("label_data", `The main container ${main} is absent.`);
      }
      labels = containerLabels(inspected.value.item);
      break;
    default:
      return assertNever(inspected);
  }
  if (labels === undefined) {
    return failure("label_data", `The main container ${main} has no label data.`);
  }
  const read = readLabelData(labels, HARNESS_NAMES);
  let data: ReturnType<typeof readLabelData>;
  switch (read.kind) {
    case "success":
      data = read;
      break;
    case "failure":
      return failure("label_data", read.message);
    case "unknown":
      return failure("label_data", read.message);
    default:
      return assertNever(read);
  }
  if (data.kind !== "success") {
    return failure("label_data", "The label data is not readable.");
  }
  const discovered = data.value;
  if (discovered.workspaceId !== workspaceId) {
    return failure("label_data", "The label data belongs to a different workspace.");
  }

  const updated = await updateWorkspace(deps.store, workspaceId, (old) => ({
    ...old,
    branch: discovered.branch,
    baseCommit: discovered.baseCommit,
    role: discovered.role ?? "independent",
    startSettings: { ...old.startSettings, harness: discovered.harness },
  }));
  switch (updated.kind) {
    case "success":
      break;
    case "failure":
    case "unknown":
      return failure("label_data", updated.message);
    default:
      return assertNever(updated);
  }

  const projectResult = deps.projects.get(discovered.projectId);
  if (!projectResult.found) {
    return failure("label_data", `There is no project ${discovered.projectId}.`);
  }
  const project = projectResult.item;
  const mirror = controllerFiles(deps.dirs).mirror(project.id);

  if (existsSync(mirror)) {
    const refreshed = await deps.refresher.refresh(project.id);
    switch (refreshed.kind) {
      case "success":
        break;
      case "failure":
        return originUnavailable(deps, project.id, refreshed.message, "failure");
      case "unknown":
        return originUnavailable(deps, project.id, refreshed.message, "unknown");
      default:
        return assertNever(refreshed);
    }
  } else {
    const made = await makeMirror(deps.clock, mirror, project.source);
    switch (made.kind) {
      case "success":
        break;
      case "failure":
        return originUnavailable(deps, project.id, made.message, "failure");
      case "unknown":
        return originUnavailable(deps, project.id, made.message, "unknown");
      default:
        return assertNever(made);
    }
  }

  const kept = await keepBase(deps.clock, mirror, workspaceId, discovered.baseCommit);
  switch (kept.kind) {
    case "success":
      return success(true);
    case "failure":
      return originUnavailable(deps, project.id, kept.message, "failure");
    case "unknown":
      return originUnavailable(deps, project.id, kept.message, "unknown");
    default:
      return assertNever(kept);
  }
}
