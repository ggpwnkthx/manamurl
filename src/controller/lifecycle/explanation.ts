import { assertNever, Bug } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { notKnown } from "../../shared/known";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { type OutsideText, outsideText, stripControlCharacters } from "../../shared/outside-text";
import type { MainEnd } from "../../shared/records/lifecycle-data";
import { workspaceKind } from "../../shared/records/projects";
import type { HostEngine } from "../containers/host-engine";
import { workspaceNames } from "../data-model/object-names";
import type { HostLoad } from "../hosts/load";
import { readLoad } from "../hosts/load";
import type { FailedStep } from "./failed-start";
import { readMain } from "./read-before-start";
import type { LifecycleDeps } from "./start";

export const EXPLANATION_LIMIT_MS = 8000; // LFC-38

const READ_TIME_LIMIT_MS = 6000;

export type StartFacts = {
  step: string;
  waitedMs: number;
  error: string;
  main: Outcome<{ state: "running" | "stopped" | "absent"; end?: MainEnd }>;
  output: Outcome<OutsideText>;
  linkCause?: string;
  load: Outcome<HostLoad>;
};

function withReadLimit<T>(clock: Clock, read: Promise<T>, fallback: () => T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let cancel = () => {};
    const finish = (value: T): void => {
      if (settled) {
        return;
      }
      settled = true;
      cancel();
      resolve(value);
    };
    const fail = (error: unknown): void => {
      if (settled) {
        return;
      }
      settled = true;
      cancel();
      reject(error);
    };
    cancel = clock.after(READ_TIME_LIMIT_MS, () => {
      finish(fallback());
    });
    read.then(finish, fail);
  });
}

async function readOutput(engine: HostEngine, workspaceId: string): Promise<Outcome<OutsideText>> {
  const names = workspaceNames(workspaceId);
  const result = await engine.read(["logs", "--tail", "40", names.main]);
  switch (result.kind) {
    case "success": {
      const { stdout, stderr } = result.value;
      const between = stdout === "" || stdout.endsWith("\n") || stderr === "" ? "" : "\n";
      const both = stdout + between + stderr;
      const cleaned = stripControlCharacters(outsideText(both, "service"));
      return success(outsideText(cleaned, "agent"));
    }
    case "failure":
      return failure(result.reason, result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}

export async function collectFacts(
  deps: LifecycleDeps,
  workspaceId: string,
  failed: FailedStep,
): Promise<StartFacts> {
  const stored = deps.store.get(workspaceKind, [workspaceId]);
  if (!stored.found) {
    throw new Bug(`There is no workspace ${workspaceId}.`);
  }
  const record = stored.item;
  let linkCause: string | undefined;
  const link = deps.links.get(workspaceId);
  if (link.found) {
    const cause = link.item.status().cause;
    if (cause !== undefined) {
      const cleaned = stripControlCharacters(outsideText(cause, "service")).slice(0, 64);
      if (cleaned.length > 0) {
        linkCause = cleaned;
      }
    }
  }

  let main: Outcome<{ state: "running" | "stopped" | "absent"; end?: MainEnd }>;
  let output: Outcome<OutsideText>;
  let load: Outcome<HostLoad>;
  const hostResult = deps.hostOf(record.hostId);
  switch (hostResult.kind) {
    case "failure":
      main = failure(hostResult.reason, hostResult.message, hostResult.externalText);
      output = failure(hostResult.reason, hostResult.message, hostResult.externalText);
      load = failure(hostResult.reason, hostResult.message, hostResult.externalText);
      break;
    case "unknown":
      main = unknown(hostResult.cause, hostResult.message, hostResult.externalText);
      output = unknown(hostResult.cause, hostResult.message, hostResult.externalText);
      load = unknown(hostResult.cause, hostResult.message, hostResult.externalText);
      break;
    case "success": {
      const host = hostResult.value;
      const status = host.status();
      const volumeLocation =
        status.facts === undefined
          ? notKnown("the location of the volumes is not known")
          : status.facts.engine.volumeLocation;
      const inProgress = deps.store
        .list(workspaceKind)
        .filter(
          (entry) =>
            entry.value.hostId === record.hostId &&
            entry.value.id !== workspaceId &&
            entry.value.state === "creating",
        ).length;
      const reads = await Promise.all([
        withReadLimit(deps.clock, readMain(host.engine, workspaceId), () =>
          unknown("timeout", "time limit"),
        ),
        withReadLimit(deps.clock, readOutput(host.engine, workspaceId), () =>
          unknown("timeout", "time limit"),
        ),
        withReadLimit(
          deps.clock,
          readLoad(host.access.route, deps.clock, volumeLocation, {
            inProgress,
            failedInLastHour: 0,
          }).then((value) => success(value)),
          () => unknown("timeout", "time limit"),
        ),
      ]);
      main = reads[0];
      output = reads[1];
      load = reads[2];
      break;
    }
    default:
      return assertNever(hostResult);
  }

  const facts: StartFacts = {
    step: failed.step,
    waitedMs: deps.clock.now() - failed.since,
    error: failedError(failed.result),
    main,
    output,
    load,
  };
  if (linkCause !== undefined) {
    facts.linkCause = linkCause;
  }
  return facts;
}

function failedError(result: Outcome<never>): string {
  switch (result.kind) {
    case "failure":
    case "unknown":
      return result.message;
    case "success":
      throw new Bug("the result of a failed step is a success.");
    default:
      return assertNever(result);
  }
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function formatOutput(text: string): string {
  const cleaned = stripControlCharacters(outsideText(text, "service")).replace(/\r\n/g, "\n");
  let lines = cleaned.split("\n");
  if (lines.length > 0 && lines[lines.length - 1] === "") {
    lines = lines.slice(0, -1);
  }
  const newest = lines.slice(-40).map((line) => line.slice(-300));
  return newest.join("\n").slice(-6000);
}

export function writeExplanation(facts: StartFacts): string {
  const lines: string[] = [];
  const errorLine = oneLine(facts.error);
  const first = `The start failed in the step ${facts.step}: ${errorLine}`;
  lines.push(first);
  lines.push(
    `Step: ${facts.step}. The controller waited ${Math.round(facts.waitedMs / 1000)} seconds.`,
  );
  if (!first.includes(facts.error)) {
    lines.push(facts.error);
  }
  switch (facts.main.kind) {
    case "success": {
      const main = facts.main.value;
      switch (main.state) {
        case "running":
          lines.push("Container: running");
          break;
        case "stopped":
          if (main.end === undefined) {
            lines.push("Container: stopped");
          } else {
            const exitCode = main.end.exitCode === null ? "none" : String(main.end.exitCode);
            lines.push(`Container: stopped, exit code ${exitCode}`);
          }
          break;
        case "absent":
          lines.push("Container: absent");
          break;
        default:
          return assertNever(main.state);
      }
      break;
    }
    case "failure":
    case "unknown":
      lines.push(`The state of the container is not known: ${facts.main.message}`);
      break;
    default:
      return assertNever(facts.main);
  }
  if (facts.linkCause !== undefined && facts.linkCause.length > 0) {
    lines.push(`Link: ${facts.linkCause}`);
  }
  if (facts.load.kind === "success") {
    const load = facts.load.value;
    const parts: string[] = [`${load.startsInProgress} starts in progress`];
    if (load.processorLoad.known) {
      parts.push(`load ${load.processorLoad.value}`);
    }
    if (load.freeMemoryBytes.known) {
      parts.push(`free memory ${Math.floor(load.freeMemoryBytes.value / 1048576)} MiB`);
    }
    if (load.freeVolumeBytes.known) {
      parts.push(`free space ${Math.floor(load.freeVolumeBytes.value / 1048576)} MiB`);
    }
    lines.push(`Host: ${parts.join(", ")}`);
  }
  const absent = facts.main.kind === "success" && facts.main.value.state === "absent";
  if (!absent) {
    switch (facts.output.kind) {
      case "success": {
        const text = formatOutput(facts.output.value.raw);
        if (text.length === 0) {
          lines.push("Last output: empty");
        } else {
          lines.push("Last output:", text);
        }
        break;
      }
      case "failure":
      case "unknown":
        lines.push(`Last output: not readable: ${facts.output.message}`);
        break;
      default:
        return assertNever(facts.output);
    }
  }
  return lines.join("\n");
}
