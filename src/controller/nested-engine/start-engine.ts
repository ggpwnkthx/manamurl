import { assertNever } from "../../shared/bug";
import { engineWaitAnswer } from "../../shared/link/functions";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import { workspaceKind } from "../../shared/records/projects";
import type { Audit, AuditTarget } from "../containers/startup-sequence";
import { workspaceNames } from "../data-model/object-names";
import type { StartContext } from "../lifecycle/start";
import { requestRead } from "../transport/workspace-link";
import { createEngineContainer } from "./engine-container";

const SERVICE_TEXT_LIMIT = 64;

function cleanServiceText(text: string): string {
  return stripControlCharacters(outsideText(text, "service")).slice(0, SERVICE_TEXT_LIMIT);
}

function labelOf(item: unknown, key: string): string | undefined {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return undefined;
  }
  const record = item as Record<string, unknown>;
  const candidates: unknown[] = [record.labels, record.Labels];
  const config = record.Config;
  if (typeof config === "object" && config !== null && !Array.isArray(config)) {
    const configRecord = config as Record<string, unknown>;
    candidates.push(configRecord.Labels, configRecord.labels);
  }
  for (const candidate of candidates) {
    if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
      continue;
    }
    const value = (candidate as Record<string, unknown>)[key];
    if (typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

function runningOf(item: unknown): boolean | undefined {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return undefined;
  }
  const state = (item as Record<string, unknown>).State;
  if (typeof state !== "object" || state === null || Array.isArray(state)) {
    return undefined;
  }
  const running = (state as Record<string, unknown>).Running;
  return typeof running === "boolean" ? running : undefined;
}

function gateAddressOf(item: unknown): Outcome<string | undefined, string> {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return unknown("bad_answer", "The inspect report of the main container is not correct.");
  }
  const config = (item as Record<string, unknown>).Config;
  if (typeof config !== "object" || config === null || Array.isArray(config)) {
    return unknown("bad_answer", "The inspect report of the main container has no Config.");
  }
  const env = (config as Record<string, unknown>).Env;
  let raw: string | undefined;
  if (Array.isArray(env)) {
    for (const entry of env) {
      if (typeof entry !== "string") {
        continue;
      }
      const separator = entry.indexOf("=");
      if (separator === -1) {
        continue;
      }
      if (entry.slice(0, separator) === "HTTPS_PROXY") {
        raw = entry.slice(separator + 1);
      }
    }
  } else if (typeof env === "object" && env !== null) {
    const value = (env as Record<string, unknown>).HTTPS_PROXY;
    if (typeof value === "string") {
      raw = value;
    }
  }
  if (raw === undefined) {
    return unknown("bad_answer", "The main container has no gate address.");
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch (error) {
    void error;
    return unknown("bad_answer", "The main container has no gate address.");
  }
  if (parsed.hostname === "") {
    return unknown("bad_answer", "The main container has no gate address.");
  }
  return success(parsed.hostname);
}

function processLimitOf(settings: Readonly<Record<string, unknown>>): number {
  return typeof settings.pids === "number" ? settings.pids : 4096;
}

export async function startNestedEngine(
  context: StartContext,
  audit: Audit,
): Promise<Outcome<true, string>> {
  const stored = context.deps.store.get(workspaceKind, [context.workspaceId]);
  if (!stored.found) {
    return failure("absent", `There is no workspace ${context.workspaceId}.`);
  }
  const record = stored.item;
  const names = workspaceNames(context.workspaceId);

  const inspected = await context.host.engine.inspect("container", names.main);
  let gateAddress: string | undefined;
  switch (inspected.kind) {
    case "failure":
      return unknown("no_answer", "The main container did not answer.");
    case "unknown":
      return inspected;
    case "success": {
      if (!inspected.value.found) {
        return failure(
          "absent",
          `There is no main container for workspace ${context.workspaceId}.`,
        );
      }
      if (record.startSettings.networkMode === "open") {
        gateAddress = undefined;
      } else {
        const address = gateAddressOf(inspected.value.item);
        switch (address.kind) {
          case "success":
            gateAddress = address.value;
            break;
          case "failure":
          case "unknown":
            return address;
          default:
            return assertNever(address);
        }
      }
      break;
    }
    default:
      return assertNever(inspected);
  }

  let engineTarget: AuditTarget;
  let kept = false;
  if (context.keep) {
    const existing = await context.host.engine.inspect("container", names.engine);
    if (existing.kind === "success" && existing.value.found) {
      const item = existing.value.item;
      if (runningOf(item) === true && labelOf(item, "manamurl.workspace") === context.workspaceId) {
        kept = true;
      }
    }
  }

  if (kept) {
    engineTarget = { name: names.engine, role: "engine" };
  } else {
    const engineImage = record.lifecycle?.images?.engine;
    if (engineImage === undefined) {
      return failure("absent", `There is no engine image for workspace ${context.workspaceId}.`);
    }
    const created = await createEngineContainer(context.host.engine, {
      workspaceId: context.workspaceId,
      projectId: record.projectId,
      image: engineImage,
      processLimit: processLimitOf(record.startSettings),
      gateAddress,
    });
    switch (created.kind) {
      case "success":
        engineTarget = created.value;
        break;
      case "failure":
        return failure(created.reason, created.message, created.externalText);
      case "unknown":
        return unknown(created.cause, created.message, created.externalText);
      default:
        return assertNever(created);
    }
  }

  const link = context.deps.links.get(context.workspaceId);
  if (!link.found) {
    return failure("absent", `There is no link for workspace ${context.workspaceId}.`);
  }
  const waited = await requestRead(link.item, "engine.wait", { details: true }, 1);
  switch (waited.kind) {
    case "failure":
      return failure(waited.reason, waited.message, waited.externalText);
    case "unknown":
      return waited;
    case "success": {
      const supportsDetails = context.hello?.supports.includes("engine.details") ?? false;
      const answer = engineWaitAnswer(supportsDetails, waited.value);
      switch (answer.kind) {
        case "failure":
          return answer;
        case "unknown":
          return unknown(answer.cause, answer.message, answer.externalText);
        case "success": {
          if (!answer.value.ready) {
            const cause = cleanServiceText(answer.value.cause ?? "no answer");
            return failure("not_ready", `The nested engine does not answer: ${cause}`);
          }
          break;
        }
        default:
          return assertNever(answer);
      }
      break;
    }
    default:
      return assertNever(waited);
  }

  return await audit([...context.targets, engineTarget]);
}
