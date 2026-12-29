import type { UnknownCause } from "../../shared/outcome";

export type EngineKind = "podman" | "docker";

export type ObjectKind = "container" | "volume" | "network" | "image";

export type EngineRefusal = "name_in_use" | "object_in_use" | "refused";

export type EngineAnswer =
  | { kind: "done" }
  | { kind: "absent" }
  | { kind: "refused"; reason: EngineRefusal }
  | { kind: "no_answer"; cause: UnknownCause };

const NO_SERVICE_PATTERNS: readonly RegExp[] = [
  /cannot connect to the docker daemon/i,
  /is the docker daemon running/i,
  /cannot connect to podman/i,
  /unable to connect to podman socket/i,
  /error during connect/i,
];

const ABSENT_PATTERNS: readonly RegExp[] = [
  /no such container/i,
  /no such volume/i,
  /no such image/i,
  /no such network/i,
  /no such object/i,
  /network not found/i,
  /network \S+ not found/i,
  /image not known/i,
];

const REFUSED_PATTERNS: readonly {
  readonly pattern: RegExp;
  readonly reason: EngineRefusal;
}[] = [
  { pattern: /name .* is (already )?in use/i, reason: "name_in_use" },
  { pattern: /already exists/i, reason: "name_in_use" },
  { pattern: /volume .* (is )?(being used|in use)/i, reason: "object_in_use" },
  { pattern: /image .* (is )?(being used|in use)/i, reason: "object_in_use" },
  { pattern: /image is in use by/i, reason: "object_in_use" },
  { pattern: /dependent child/i, reason: "object_in_use" },
  { pattern: /has active endpoints/i, reason: "object_in_use" },
  { pattern: /network .* is being used/i, reason: "object_in_use" },
  { pattern: /invalid reference format/i, reason: "refused" },
  { pattern: /permission denied while trying/i, reason: "refused" },
  { pattern: /invalid argument/i, reason: "refused" },
];

export function classifyAnswer(output: { exitCode: number; stderr: string }): EngineAnswer {
  if (output.exitCode === 0) {
    return { kind: "done" };
  }
  if (NO_SERVICE_PATTERNS.some((pattern) => pattern.test(output.stderr))) {
    return { kind: "no_answer", cause: "no_engine_service" };
  }
  if (ABSENT_PATTERNS.some((pattern) => pattern.test(output.stderr))) {
    return { kind: "absent" };
  }
  for (const entry of REFUSED_PATTERNS) {
    if (entry.pattern.test(output.stderr)) {
      return { kind: "refused", reason: entry.reason };
    }
  }
  return { kind: "no_answer", cause: "error_text_not_known" };
}
