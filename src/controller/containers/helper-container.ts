import { assertNever } from "../../shared/bug";
import type { IdSource } from "../../shared/id-source";
import { type Outcome, success, unknown } from "../../shared/outcome";
import type { ContainerSpec } from "./container-spec";
import { type CreateReason, createContainer } from "./create-container";
import type { HostEngine, ProgramResult } from "./host-engine";

export type HelperJob = {
  image: string;
  projectId: string;
  volumes: { name: string; at: string }[];
  argv: string[];
  stdin?: string;
};

function exitedCode(item: unknown): number | undefined {
  if (typeof item !== "object" || item === null) {
    return undefined;
  }
  const state = (item as Record<string, unknown>).State;
  if (typeof state !== "object" || state === null) {
    return undefined;
  }
  const record = state as Record<string, unknown>;
  if (record.Status !== "exited" && record.Status !== "stopped") {
    return undefined;
  }
  const exitCode = record.ExitCode;
  return typeof exitCode === "number" && Number.isInteger(exitCode) ? exitCode : undefined;
}

export async function runHelper(
  engine: HostEngine,
  ids: IdSource,
  job: HelperJob,
): Promise<Outcome<ProgramResult, CreateReason>> {
  const name = `manamurl-helper-${ids.randomId(10)}`;
  const spec: ContainerSpec = {
    name,
    role: "helper",
    image: job.image,
    command: [...job.argv],
    network: { kind: "none" },
    volumes: job.volumes.map((volume) => ({
      name: volume.name,
      at: volume.at,
      readOnly: false,
    })),
    tmpfs: [{ at: "/tmp" }],
    limits: { processes: 256 },
    labels: {
      "manamurl.managed": "1",
      "manamurl.project": job.projectId,
      "manamurl.role": "helper",
    },
    env: {},
    interactive: true,
  };
  const created = await createContainer(engine, spec);
  switch (created.kind) {
    case "failure":
    case "unknown":
      return created;
    case "success":
      break;
    default:
      return assertNever(created);
  }
  const ran = await engine.run(["start", "--attach", "--interactive", name], job.stdin ?? "");
  switch (ran.kind) {
    case "failure":
      return ran;
    case "unknown":
      return unknown("interrupted", "it is not known if the helper container ended");
    case "success":
      break;
    default:
      return assertNever(ran);
  }
  const inspected = await engine.inspect("container", name);
  let exitCode: number | undefined;
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      return unknown("interrupted", "it is not known if the helper container ended");
    case "success": {
      if (!inspected.value.found) {
        return unknown("interrupted", "it is not known if the helper container ended");
      }
      exitCode = exitedCode(inspected.value.item);
      if (exitCode === undefined) {
        return unknown("interrupted", "it is not known if the helper container ended");
      }
      break;
    }
    default:
      return assertNever(inspected);
  }
  const removed = await engine.change(["rm", name]);
  switch (removed.kind) {
    case "failure":
    case "unknown":
      return removed;
    case "success":
      return success({
        exitCode,
        stdout: ran.value.stdout,
        stderr: ran.value.stderr,
      });
    default:
      return assertNever(removed);
  }
}
