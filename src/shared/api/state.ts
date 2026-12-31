import { z } from "zod";
import { defineMethod } from "./method";

export const Time: z.ZodType<number> = z.number().int().min(0);

export const hostFactsSchema = z.strictObject({
  engine: z.string().optional(),
  engineVersion: z.string().optional(),
  rootless: z.boolean().optional(),
  userns: z.boolean().optional(),
  cgroup: z.string().optional(),
  arch: z.enum(["x64", "arm64"]).optional(),
  os: z.string().optional(),
  cpus: z.number().int().optional(),
  memoryBytes: z.number().int().optional(),
  seccomp: z.boolean().optional(),
  apparmor: z.boolean().optional(),
  selinux: z.boolean().optional(),
  nesting: z
    .strictObject({
      ok: z.boolean(),
      reason: z.string().optional(),
    })
    .optional(),
});

export type HostFacts = z.infer<typeof hostFactsSchema>;

export const egressSchema = z.strictObject({
  mode: z.enum(["open", "public", "allowlist"]),
  allow: z.array(z.string()),
});

export type Egress = z.infer<typeof egressSchema>;

export const limitsSchema = z.strictObject({
  memoryMb: z.number().int().optional(),
  cpus: z.number().optional(),
  pids: z.number().int().optional(),
});

export type Limits = z.infer<typeof limitsSchema>;

export const hostSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  ssh: z
    .strictObject({
      target: z.string(),
      port: z.number().int().optional(),
      identityFile: z.string().optional(),
    })
    .optional(),
  engine: z.string().optional(),
  logins: z.boolean(),
  maxWorkspaces: z.number().int(),
  state: z.string(),
  cause: z.string().optional(),
  facts: hostFactsSchema.optional(),
  lastCheck: Time.optional(),
  containersKnown: z.boolean(),
});

export type Host = z.infer<typeof hostSchema>;

export const crewSchema = z.strictObject({
  harness: z.string(),
  model: z.string().optional(),
  harnesses: z.array(z.string()),
  allowedModels: z.record(z.string(), z.array(z.string())).optional(),
  hosts: z.array(z.string()),
  atOnce: z.number().int(),
  assessor: z
    .strictObject({
      harness: z.string(),
      model: z.string().optional(),
    })
    .optional(),
  paused: z.enum(["person", "limit"]).optional(),
});

export type Crew = z.infer<typeof crewSchema>;

export const projectSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  source: z.string(),
  defaultBranch: z.string(),
  image: z.string().optional(),
  imageDigest: z.string().optional(),
  imageAt: Time.optional(),
  newerImages: z.boolean(),
  setup: z.string().optional(),
  testCommand: z.string().optional(),
  testMinutes: z.number().int().optional(),
  ports: z.array(z.number().int()).optional(),
  publish: z.enum(["ask", "allow", "deny"]),
  publicSkills: z.enum(["off", "ask"]),
  defaults: z.strictObject({
    host: z.string(),
    harness: z.string(),
    model: z.string().optional(),
    nested: z.boolean(),
    egress: egressSchema,
    limits: limitsSchema,
  }),
  orchestrator: crewSchema.optional(),
});

export type Project = z.infer<typeof projectSchema>;

export const stepSchema = z.strictObject({
  id: z.string(),
  label: z.string(),
  state: z.enum(["todo", "doing", "done", "failed"]),
  startedAt: Time.optional(),
  ms: z.number().int().optional(),
});

export type Step = z.infer<typeof stepSchema>;

export const agentStatusSchema = z.strictObject({
  state: z.string(),
  source: z.string(),
  ageMs: z.number().int(),
  message: z.string().optional(),
  cause: z.string().optional(),
});

export type AgentStatus = z.infer<typeof agentStatusSchema>;

export const terminalInfoSchema = z.strictObject({
  id: z.string(),
  title: z.string(),
  kind: z.enum(["agent", "shell", "setup", "command"]),
  cols: z.number().int(),
  rows: z.number().int(),
  running: z.boolean(),
  exitCode: z.number().int().optional(),
});

export type TerminalInfo = z.infer<typeof terminalInfoSchema>;

export const workspaceSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  projectId: z.string(),
  hostId: z.string(),
  harness: z.string(),
  model: z.string().optional(),
  branch: z.string(),
  base: z.string(),
  role: z.literal("orchestrator").optional(),
  parentId: z.string().optional(),
  state: z.string(),
  shown: z.string(),
  stateAt: Time,
  cause: z.string().optional(),
  controlled: z.boolean(),
  archivedAt: Time.optional(),
  pinnedAt: Time.optional(),
  route: z.enum(["ok", "fail", "not known"]),
  agent: agentStatusSchema.optional(),
  progress: z.array(stepSchema).optional(),
  terminals: z.array(terminalInfoSchema),
});

export type Workspace = z.infer<typeof workspaceSchema>;

export const seenMarkObjectSchema = z.strictObject({
  workspaceId: z.string(),
  turn: z.number().int().min(0),
  at: Time,
});

export type SeenMarkObject = z.infer<typeof seenMarkObjectSchema>;

export const stateResultSchema = z.strictObject({
  revision: z.string().regex(/^[0-9a-f]{64}$/),
  objects: z.strictObject({
    host: z.array(hostSchema).min(1).optional(),
    project: z.array(projectSchema).min(1).optional(),
    workspace: z.array(workspaceSchema).min(1).optional(),
    seenMark: z.array(seenMarkObjectSchema).min(1).optional(),
  }),
});

export type StateResult = z.infer<typeof stateResultSchema>;

export const agentSeenParamsSchema = z.strictObject({
  id: z.string(),
  turn: z.number().int().min(0),
});

export const state = defineMethod({
  name: "state",
  class: "read",
  params: z.object({}),
  result: stateResultSchema,
  what: "The state could not be read.",
});

export const agentSeen = defineMethod({
  name: "agent.seen",
  class: "record",
  params: agentSeenParamsSchema,
  result: z.strictObject({ at: Time }),
  what: "The seen mark was not saved.",
});
