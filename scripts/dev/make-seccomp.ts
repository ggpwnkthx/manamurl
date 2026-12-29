import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";

const SOURCE = "/usr/share/containers/seccomp.json";
const OUTPUT = resolve(import.meta.dir, "../../images/seccomp/workspace.json");

const argSchema = z.object({
  index: z.number(),
  value: z.number(),
  valueTwo: z.number().optional(),
  op: z.string(),
});

const ruleSchema = z.object({
  names: z.array(z.string()),
  action: z.string(),
  errnoRet: z.number().optional(),
  args: z.array(argSchema).nullable().optional(),
  includes: z.unknown().optional(),
  excludes: z.unknown().optional(),
});

const sourceSchema = z.object({
  syscalls: z.array(ruleSchema),
});

type FlatArg = {
  index: number;
  value: number;
  valueTwo?: number;
  op: string;
};

type FlatRule = {
  names: string[];
  action: string;
  errnoRet?: number;
  args?: FlatArg[];
};

type OutputRule = FlatRule & { processors?: string[] };

// NST-31 and the calls that the workspace profile refuses.
const REMOVED_NAMES = new Set([
  "clone",
  "clone3",
  "unshare",
  "setns",
  "mount",
  "umount",
  "umount2",
  "pivot_root",
  "chroot",
  "mount_setattr",
  "move_mount",
  "open_tree",
  "sethostname",
  "setdomainname",
  "bpf",
  "keyctl",
  "perf_event_open",
  "fsopen",
  "fsconfig",
  "fsmount",
  "fspick",
  "reboot",
  "kexec_load",
  "kexec_file_load",
  "init_module",
  "finit_module",
  "delete_module",
  "settimeofday",
  "stime",
  "clock_settime",
  "clock_settime64",
  "adjtimex",
  "clock_adjtime",
  "clock_adjtime64",
  "syslog",
  "pidfd_getfd",
  "fanotify_init",
  "userfaultfd",
  "socket",
]);

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  if (typeof value === "object") {
    return Object.keys(value).length === 0;
  }
  return false;
}

function copyArgs(args: z.infer<typeof argSchema>[] | null | undefined): FlatArg[] | undefined {
  if (args === undefined || args === null || args.length === 0) {
    return undefined;
  }
  return args.map((arg) => {
    const copied: FlatArg = { index: arg.index, value: arg.value, op: arg.op };
    if (arg.valueTwo !== undefined) {
      copied.valueTwo = arg.valueTwo;
    }
    return copied;
  });
}

function flatRule(rule: z.infer<typeof ruleSchema>): FlatRule {
  const copy: FlatRule = { names: rule.names, action: rule.action };
  if (rule.errnoRet !== undefined) {
    copy.errnoRet = rule.errnoRet;
  }
  const args = copyArgs(rule.args);
  if (args !== undefined) {
    copy.args = args;
  }
  return copy;
}

const raw = JSON.parse(readFileSync(SOURCE, "utf8")) as unknown;
const source = sourceSchema.parse(raw);

const allowedNames = new Set<string>();
const personalityRules: FlatRule[] = [];

for (const rule of source.syscalls) {
  if (rule.names.includes("personality")) {
    personalityRules.push(flatRule(rule));
    continue;
  }
  if (
    rule.action === "SCMP_ACT_ALLOW" &&
    isEmpty(rule.args) &&
    isEmpty(rule.includes) &&
    isEmpty(rule.excludes)
  ) {
    for (const name of rule.names) {
      if (!REMOVED_NAMES.has(name)) {
        allowedNames.add(name);
      }
    }
  }
}

const syscalls: OutputRule[] = [
  { names: [...allowedNames].sort(), action: "SCMP_ACT_ALLOW" },
  ...personalityRules,
  {
    names: ["clone"],
    action: "SCMP_ACT_ALLOW",
    args: [{ index: 0, value: 2114060288, valueTwo: 0, op: "SCMP_CMP_MASKED_EQ" }],
  },
  { names: ["clone3"], action: "SCMP_ACT_ERRNO", errnoRet: 38 },
  ...[1, 2, 10, 16].map(
    (domain): OutputRule => ({
      names: ["socket"],
      action: "SCMP_ACT_ALLOW",
      args: [{ index: 0, value: domain, op: "SCMP_CMP_EQ" }],
    }),
  ),
  {
    names: ["arch_prctl", "modify_ldt"],
    action: "SCMP_ACT_ALLOW",
    processors: ["x86_64"],
  },
  {
    names: [
      "cacheflush",
      "set_tls",
      "breakpoint",
      "sync_file_range2",
      "arm_fadvise64_64",
      "arm_sync_file_range",
    ],
    action: "SCMP_ACT_ALLOW",
    processors: ["arm64"],
  },
];

const profile = {
  defaultAction: "SCMP_ACT_ERRNO",
  defaultErrnoRet: 1,
  syscalls,
};

mkdirSync(dirname(OUTPUT), { recursive: true });
writeFileSync(OUTPUT, `${JSON.stringify(profile, null, 2)}\n`);
