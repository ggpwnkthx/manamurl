import { z } from "zod";

const instanceSchema = z.string().regex(/^[0-9a-f]{32}$/);
const revisionSchema = z.number().int().min(0);
const terminalSchema = z.string().regex(/^[a-z0-9-]{1,64}$/);
const channelSchema = z.number().int().min(1).max(4294967295);
const generationSchema = z.number().int().min(1);
const colsSchema = z.number().int().min(1).max(1000);
const rowsSchema = z.number().int().min(1).max(1000);
const stateSchema = z.enum(["running", "ended"]);

export type HelloAnswer = {
  protocol: unknown;
  instance: string;
  revision: number;
  supports: string[];
  needs: string[];
  name?: unknown;
  kernel?: unknown;
  limits?: unknown;
  agent?: unknown;
  terminals?: unknown;
  ports?: unknown;
  engine?: unknown;
  tests?: unknown;
  repository?: unknown;
  prompted?: unknown;
  access?: "owner" | undefined;
};

export const helloAnswerSchema = z.object({
  protocol: z.unknown(),
  instance: instanceSchema,
  revision: revisionSchema,
  supports: z.array(z.string()),
  needs: z.array(z.string()),
  name: z.unknown().optional(),
  kernel: z.unknown().optional(),
  limits: z.unknown().optional(),
  agent: z.unknown().optional(),
  terminals: z.unknown().optional(),
  ports: z.unknown().optional(),
  engine: z.unknown().optional(),
  tests: z.unknown().optional(),
  repository: z.unknown().optional(),
  prompted: z.unknown().optional(),
  access: z.literal("owner").optional(),
});

export type TerminalDetails = {
  terminal: string;
  generation: number;
  cols: number;
  rows: number;
  state: "running" | "ended";
  exitCode: number | null;
};

export const terminalDetailsSchema = z.object({
  terminal: terminalSchema,
  generation: generationSchema,
  cols: colsSchema,
  rows: rowsSchema,
  state: stateSchema,
  exitCode: z.number().nullable(),
});

export type StateEvent = {
  instance: string;
  revision: number;
  changes: { set: Record<string, unknown>; removed: string[] };
};

export const stateEventSchema = z.object({
  instance: instanceSchema,
  revision: revisionSchema,
  changes: z.object({
    set: z.record(z.string(), z.unknown()),
    removed: z.array(z.string()),
  }),
});

export const helloParamsSchema = z.object({
  protocols: z.array(z.number()),
  supports: z.array(z.string()),
  needs: z.array(z.string()),
});

export const pingParamsSchema = z.object({});
export const pongSchema = z.literal("pong");

export const supervisorReportParamsSchema = z.object({});
export const supervisorReportAnswerSchema = z.object({
  capEff: z.string(),
  capBnd: z.string(),
  noNewPrivs: z.string(),
  seccomp: z.string(),
});

export const termOpenParamsSchema = z.object({
  terminal: terminalSchema,
  argv: z.array(z.string()).min(1),
  env: z.record(z.string(), z.string()),
  cwd: z.string(),
  cols: colsSchema,
  rows: rowsSchema,
});

export const termAttachParamsSchema = z.object({
  terminal: terminalSchema,
  generation: generationSchema,
  channel: channelSchema,
});
export const termAttachAnswerSchema = z.object({
  cols: colsSchema,
  rows: rowsSchema,
  screen: z.string(),
});

export const termDetachParamsSchema = z.object({
  terminal: terminalSchema,
  generation: generationSchema,
  channel: channelSchema,
});

export const termResizeParamsSchema = z.object({
  terminal: terminalSchema,
  generation: generationSchema,
  cols: colsSchema,
  rows: rowsSchema,
});

export const termCloseParamsSchema = z.object({
  terminal: terminalSchema,
});

export const termReadParamsSchema = z.object({
  terminal: terminalSchema,
  lines: z.number().int().min(1).max(2000).optional(),
});
export const termReadAnswerSchema = z.object({
  text: z.string(),
  cut: z.boolean(),
});

export const termStateParamsSchema = z.object({
  terminal: terminalSchema,
});
export const termStateAnswerSchema = z.object({
  state: stateSchema,
  exitCode: z.number().nullable(),
});

export const engineWaitParamsSchema = z.object({});
export const engineWaitAnswerSchema = z.unknown();

export const terminalScreenSchema = z.object({
  terminal: terminalSchema,
  channel: channelSchema,
  cols: colsSchema,
  rows: rowsSchema,
  screen: z.string(),
});

export const tcpOpenParamsSchema = z.object({
  channel: channelSchema,
  port: z.number().int().min(1).max(65535),
});
export const tcpOpenAnswerSchema = z.object({
  channel: channelSchema,
});

export const trueSchema = z.literal(true);
