import { z } from "zod";
import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success } from "../../shared/outcome";
import type { ContainerRole } from "./container-spec";
import type { HostEngine } from "./host-engine";
import { type FlatProfile, profileFor } from "./seccomp-profile";

const argSchema = z.strictObject({
  index: z.number(),
  value: z.number(),
  valueTwo: z.number().optional(),
  op: z.string(),
});

const ruleSchema = z.strictObject({
  names: z.array(z.string()),
  action: z.string(),
  errnoRet: z.number().optional(),
  args: z.array(argSchema).optional(),
});

const profileSchema = z.strictObject({
  defaultAction: z.string(),
  defaultErrnoRet: z.number().optional().default(1),
  architectures: z.array(z.string()),
  syscalls: z.array(ruleSchema),
});

function field(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  return (value as Record<string, unknown>)[key];
}

function parseJson(text: string): Outcome<unknown, "no_evidence"> {
  try {
    return success(JSON.parse(text));
  } catch {
    return failure("no_evidence", "the seccomp profile is not JSON");
  }
}

function parseSeccomp(value: unknown): Outcome<FlatProfile, "no_evidence"> {
  const parsed = profileSchema.safeParse(value);
  if (parsed.success) {
    return success({
      defaultAction: parsed.data.defaultAction,
      defaultErrnoRet: parsed.data.defaultErrnoRet,
      architectures: parsed.data.architectures,
      syscalls: parsed.data.syscalls.map((rule) => ({
        names: rule.names,
        action: rule.action,
        ...(rule.errnoRet === undefined ? {} : { errnoRet: rule.errnoRet }),
        ...(rule.args === undefined
          ? {}
          : {
              args: rule.args.map((arg) => ({
                index: arg.index,
                value: arg.value,
                op: arg.op,
                ...(arg.valueTwo === undefined ? {} : { valueTwo: arg.valueTwo }),
              })),
            }),
      })),
    });
  }
  const issue = parsed.error.issues[0];
  if (issue !== undefined && issue.code === "unrecognized_keys") {
    const key = issue.keys[0] ?? "";
    return failure("no_evidence", `the seccomp profile has the unknown key ${key}`);
  }
  return failure("no_evidence", "the seccomp profile is not a known profile");
}

function parseSeccompText(text: string): Outcome<FlatProfile, "no_evidence"> {
  const parsed = parseJson(text);
  switch (parsed.kind) {
    case "failure":
    case "unknown":
      return parsed;
    case "success":
      return parseSeccomp(parsed.value);
    default:
      return assertNever(parsed);
  }
}

export async function readOciConfigText(
  engine: HostEngine,
  report: unknown,
): Promise<Outcome<string, "no_evidence">> {
  const path = field(report, "OCIConfigPath");
  if (typeof path !== "string") {
    return failure("no_evidence", "the engine report has no OCIConfigPath");
  }
  const file = await engine.readHostFile(path);
  switch (file.kind) {
    case "failure":
    case "unknown":
      return file;
    case "success":
      return success(file.value);
    default:
      return assertNever(file);
  }
}

async function readPodmanProfile(
  engine: HostEngine,
  report: unknown,
): Promise<Outcome<FlatProfile, "no_evidence">> {
  const text = await readOciConfigText(engine, report);
  switch (text.kind) {
    case "failure":
    case "unknown":
      return text;
    case "success": {
      const config = parseJson(text.value);
      switch (config.kind) {
        case "failure":
        case "unknown":
          return config;
        case "success": {
          const linux = field(config.value, "linux");
          const seccomp = field(linux, "seccomp");
          if (seccomp === undefined) {
            return failure("no_evidence", "the seccomp profile has no linux.seccomp");
          }
          return parseSeccomp(seccomp);
        }
        default:
          return assertNever(config);
      }
    }
    default:
      return assertNever(text);
  }
}

function readDockerProfile(report: unknown): Outcome<FlatProfile, "no_evidence"> {
  const hostConfig = field(report, "HostConfig");
  const securityOpt = field(hostConfig, "SecurityOpt");
  const entries = Array.isArray(securityOpt) ? securityOpt : [];
  const entry = entries.find(
    (item): item is string => typeof item === "string" && item.startsWith("seccomp="),
  );
  if (entry === undefined) {
    return failure("no_evidence", "the engine report has no seccomp security option");
  }
  const text = entry.slice("seccomp=".length);
  if (text === "unconfined") {
    return failure("no_evidence", "the seccomp profile is unconfined");
  }
  return parseSeccompText(text);
}

export async function readAppliedProfile(
  engine: HostEngine,
  report: unknown,
): Promise<Outcome<FlatProfile, "no_evidence">> {
  if (engine.facts.engine === "podman") {
    return await readPodmanProfile(engine, report);
  }
  return readDockerProfile(report);
}

function normalizedRule(rule: FlatProfile["syscalls"][number]): {
  action: string;
  errnoRet: number | null;
  args: { index: number; value: number; valueTwo: number; op: string }[];
} {
  const args = (rule.args ?? []).map((arg) => ({
    index: arg.index,
    value: arg.value,
    valueTwo: arg.valueTwo ?? 0,
    op: arg.op,
  }));
  args.sort(
    (left, right) =>
      left.index - right.index || left.value - right.value || left.op.localeCompare(right.op),
  );
  return {
    action: rule.action,
    errnoRet: rule.action === "SCMP_ACT_ERRNO" ? (rule.errnoRet ?? 1) : null,
    args,
  };
}

function profileEntries(profile: FlatProfile): string[] {
  const entries: string[] = [];
  for (const rule of profile.syscalls) {
    const normalized = normalizedRule(rule);
    for (const name of rule.names) {
      entries.push(JSON.stringify({ name, ...normalized }));
    }
  }
  entries.sort();
  return entries;
}

function architectureSet(profile: FlatProfile): string[] {
  return [...new Set(profile.architectures)].sort();
}

export function sameProfile(applied: FlatProfile, expected: FlatProfile): boolean {
  if (applied.defaultAction !== expected.defaultAction) {
    return false;
  }
  if ((applied.defaultErrnoRet ?? 1) !== (expected.defaultErrnoRet ?? 1)) {
    return false;
  }
  const leftArchitectures = architectureSet(applied);
  const rightArchitectures = architectureSet(expected);
  if (JSON.stringify(leftArchitectures) !== JSON.stringify(rightArchitectures)) {
    return false;
  }
  return JSON.stringify(profileEntries(applied)) === JSON.stringify(profileEntries(expected));
}

export async function checkProfileIdentity(
  engine: HostEngine,
  role: ContainerRole,
  report: unknown,
): Promise<Outcome<true, "no_evidence" | "different_profile">> {
  const applied = await readAppliedProfile(engine, report);
  switch (applied.kind) {
    case "failure":
    case "unknown":
      return applied;
    case "success": {
      const expected = profileFor(role, engine.facts.architecture);
      switch (expected.kind) {
        case "failure":
          return failure("no_evidence", expected.message);
        case "unknown":
          return expected;
        case "success": {
          if (!sameProfile(applied.value, expected.value)) {
            return failure("different_profile", "the container has a different seccomp profile");
          }
          return success(true);
        }
        default:
          return assertNever(expected);
      }
    }
    default:
      return assertNever(applied);
  }
}
