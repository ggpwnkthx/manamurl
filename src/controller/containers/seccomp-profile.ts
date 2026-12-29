import workspaceProfile from "../../../images/seccomp/workspace.json";
import { failure, type Outcome, success } from "../../shared/outcome";
import type { ContainerRole } from "./container-spec";

export type FlatProfile = {
  defaultAction: string;
  defaultErrnoRet: number;
  architectures: string[];
  syscalls: {
    names: string[];
    action: string;
    errnoRet?: number;
    args?: { index: number; value: number; valueTwo?: number; op: string }[];
  }[];
};

type FlatRule = FlatProfile["syscalls"][number];
type FlatArg = NonNullable<FlatRule["args"]>[number];

type RawArg = {
  index: number;
  value: number;
  valueTwo?: number;
  op: string;
};

type RawRule = {
  names: string[];
  action: string;
  errnoRet?: number;
  args?: RawArg[];
  processors?: string[];
};

type RawProfile = {
  defaultAction: string;
  defaultErrnoRet: number;
  syscalls: RawRule[];
};

const raw: RawProfile = workspaceProfile;

const ARCHITECTURES: Record<"x86_64" | "arm64", string[]> = {
  x86_64: ["SCMP_ARCH_X86_64", "SCMP_ARCH_X86", "SCMP_ARCH_X32"],
  arm64: ["SCMP_ARCH_AARCH64", "SCMP_ARCH_ARM"],
};

function flattenRule(rule: RawRule): FlatRule {
  const flat: FlatRule = { names: [...rule.names], action: rule.action };
  if (rule.errnoRet !== undefined) {
    flat.errnoRet = rule.errnoRet;
  }
  if (rule.args !== undefined) {
    flat.args = rule.args.map((arg) => {
      const copied: FlatArg = { index: arg.index, value: arg.value, op: arg.op };
      if (arg.valueTwo !== undefined) {
        copied.valueTwo = arg.valueTwo;
      }
      return copied;
    });
  }
  return flat;
}

export function profileFor(
  role: ContainerRole,
  architecture: "x86_64" | "arm64",
): Outcome<FlatProfile, "role_not_ready"> {
  if (role === "engine") {
    return failure("role_not_ready", "the engine container comes with M2-S10");
  }
  const syscalls: FlatRule[] = [];
  for (const rule of raw.syscalls) {
    if (rule.processors !== undefined && !rule.processors.includes(architecture)) {
      continue;
    }
    syscalls.push(flattenRule(rule));
  }
  return success({
    defaultAction: raw.defaultAction,
    defaultErrnoRet: raw.defaultErrnoRet,
    architectures: [...ARCHITECTURES[architecture]],
    syscalls,
  });
}

export function decideCall(
  profile: FlatProfile,
  name: string,
  args: number[],
): { action: string; errnoRet: number } {
  for (const rule of profile.syscalls) {
    if (!rule.names.includes(name)) {
      continue;
    }
    let agrees = true;
    for (const condition of rule.args ?? []) {
      const actual = args[condition.index];
      if (actual === undefined) {
        agrees = false;
        break;
      }
      if (condition.op === "SCMP_CMP_MASKED_EQ") {
        if ((actual & condition.value) !== (condition.valueTwo ?? 0)) {
          agrees = false;
          break;
        }
      } else if (condition.op === "SCMP_CMP_EQ") {
        if (actual !== condition.value) {
          agrees = false;
          break;
        }
      } else {
        agrees = false;
        break;
      }
    }
    if (agrees) {
      return { action: rule.action, errnoRet: rule.errnoRet ?? 1 };
    }
  }
  return { action: profile.defaultAction, errnoRet: profile.defaultErrnoRet };
}
