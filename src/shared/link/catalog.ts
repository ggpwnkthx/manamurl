import { z } from "zod";
import { Bug } from "../bug";
import { changeAnswerSchema } from "./change-answer";
import {
  engineWaitAnswerSchema,
  engineWaitParamsSchema,
  helloAnswerSchema,
  helloParamsSchema,
  pingParamsSchema,
  pongSchema,
  stateEventSchema,
  supervisorReportAnswerSchema,
  supervisorReportParamsSchema,
  tcpOpenAnswerSchema,
  tcpOpenParamsSchema,
  termAttachAnswerSchema,
  termAttachParamsSchema,
  termCloseParamsSchema,
  termDetachParamsSchema,
  terminalScreenSchema,
  termOpenParamsSchema,
  termReadAnswerSchema,
  termReadParamsSchema,
  termResizeParamsSchema,
  termStateAnswerSchema,
  termStateParamsSchema,
  trueSchema,
} from "./schemas";

export type LinkCatalogEntry = {
  sender: "controller" | "supervisor";
  seconds: number | "event";
  roomSeconds?: number;
  repeat: "read" | "change" | "session" | "delivery" | "state";
  params: z.ZodType;
  answer: z.ZodType;
};

export const notReady: z.ZodType = z.never();

const operationSchema = z.string().regex(/^[0-9a-f]{32}$/);

function makeEntry(
  sender: LinkCatalogEntry["sender"],
  seconds: LinkCatalogEntry["seconds"],
  repeat: LinkCatalogEntry["repeat"],
  roomSeconds?: number,
  schemas?: { params?: z.ZodType; answer?: z.ZodType },
): LinkCatalogEntry {
  const params = schemas?.params ?? notReady;
  const answer = schemas?.answer ?? notReady;
  if (roomSeconds === undefined) {
    return { sender, seconds, repeat, params, answer };
  }
  return { sender, seconds, roomSeconds, repeat, params, answer };
}

export const LINK_CATALOG: Readonly<Record<string, LinkCatalogEntry>> = {
  hello: makeEntry("controller", 30, "read", undefined, {
    params: helloParamsSchema,
    answer: helloAnswerSchema,
  }),
  ping: makeEntry("controller", 20, "read", undefined, {
    params: pingParamsSchema,
    answer: pongSchema,
  }),
  rename: makeEntry("controller", 60, "change"),
  "engine.wait": makeEntry("controller", 60, "read", undefined, {
    params: engineWaitParamsSchema,
    answer: engineWaitAnswerSchema,
  }),
  "supervisor.report": makeEntry("controller", 10, "read", undefined, {
    params: supervisorReportParamsSchema,
    answer: supervisorReportAnswerSchema,
  }),
  "supervisor.log": makeEntry("controller", 5, "read"),
  others: makeEntry("controller", 10, "read"),
  "term.open": makeEntry("controller", 60, "change", undefined, {
    params: termOpenParamsSchema.extend({ op: operationSchema }),
    answer: changeAnswerSchema,
  }),
  "term.attach": makeEntry("controller", 60, "session", undefined, {
    params: termAttachParamsSchema,
    answer: termAttachAnswerSchema,
  }),
  "term.detach": makeEntry("controller", 60, "session", undefined, {
    params: termDetachParamsSchema,
    answer: trueSchema,
  }),
  "term.resize": makeEntry("controller", 60, "session", undefined, {
    params: termResizeParamsSchema,
    answer: trueSchema,
  }),
  "term.close": makeEntry("controller", 60, "change", undefined, {
    params: termCloseParamsSchema.extend({ op: operationSchema }),
    answer: changeAnswerSchema,
  }),
  "term.read": makeEntry("controller", 60, "read", undefined, {
    params: termReadParamsSchema,
    answer: termReadAnswerSchema,
  }),
  "term.state": makeEntry("controller", 60, "read", undefined, {
    params: termStateParamsSchema,
    answer: termStateAnswerSchema,
  }),
  "terminal.screen": makeEntry("supervisor", "event", "state", undefined, {
    params: terminalScreenSchema,
  }),
  "terminal.lagged": makeEntry("supervisor", "event", "state"),
  terminals: makeEntry("supervisor", "event", "state", undefined, {
    params: stateEventSchema,
  }),
  "term.type": makeEntry("controller", 60, "delivery"),
  "agent.tell": makeEntry("controller", 600, "delivery"),
  told: makeEntry("supervisor", "event", "state"),
  "repo.init": makeEntry("controller", 1200, "change"),
  "repo.status": makeEntry("controller", 60, "read"),
  "repo.diff": makeEntry("controller", 60, "read"),
  "repo.commit": makeEntry("controller", 600, "change"),
  "repo.discard": makeEntry("controller", 60, "change"),
  "repo.restore": makeEntry("controller", 60, "change"),
  "repo.log": makeEntry("controller", 60, "read"),
  "repo.snapshot": makeEntry("controller", 60, "change"),
  snapshot: makeEntry("supervisor", "event", "state"),
  "repo.base": makeEntry("controller", 60, "change"),
  "checkpoint.list": makeEntry("controller", 60, "read"),
  "checkpoint.take": makeEntry("controller", 300, "change"),
  "checkpoint.diff": makeEntry("controller", 300, "read"),
  "checkpoint.plan": makeEntry("controller", 60, "read"),
  "checkpoint.restore": makeEntry("controller", 300, "change"),
  changes: makeEntry("supervisor", "event", "state"),
  "fs.list": makeEntry("controller", 60, "read"),
  "fs.read": makeEntry("controller", 60, "read"),
  "fs.write": makeEntry("controller", 60, "change"),
  "activity.list": makeEntry("controller", 3, "read"),
  "activity.checkpoints": makeEntry("controller", 2.5, "read"),
  search: makeEntry("controller", 2, "read"),
  "search.words": makeEntry("controller", 10, "read"),
  "tests.command": makeEntry("controller", 3, "read"),
  "tests.run": makeEntry("controller", 60, "change"),
  "tests.cancel": makeEntry("controller", 60, "change"),
  tests: makeEntry("supervisor", "event", "state"),
  "tcp.open": makeEntry("controller", 15, "session", undefined, {
    params: tcpOpenParamsSchema,
    answer: tcpOpenAnswerSchema,
  }),
  "devices.put": makeEntry("controller", 20, "change"),
  "device.open": makeEntry("supervisor", 15, "session"),
  ports: makeEntry("supervisor", "event", "state", undefined, {
    params: stateEventSchema,
  }),
  agent: makeEntry("supervisor", "event", "state", undefined, {
    params: stateEventSchema,
  }),
  vitals: makeEntry("supervisor", "event", "state"),
  limits: makeEntry("supervisor", "event", "state"),
  turn: makeEntry("supervisor", "event", "state"),
  "login.put": makeEntry("controller", 30, "change", 60),
  "login.look": makeEntry("controller", 60, "read"),
  "login.changed": makeEntry("controller", 60, "read"),
  "skill.plan": makeEntry("controller", 30, "change"),
  "skill.put": makeEntry("controller", 30, "change"),
  "agent.status": makeEntry("supervisor", 60, "read"),
  "agent.devices": makeEntry("supervisor", 60, "read"),
  "agent.spawn": makeEntry("supervisor", 60, "change"),
  "agent.ls": makeEntry("supervisor", 60, "read"),
  "agent.show": makeEntry("supervisor", 60, "read"),
  "agent.change": makeEntry("supervisor", 60, "change"),
  "agent.diff": makeEntry("supervisor", 60, "read"),
  "agent.read": makeEntry("supervisor", 60, "read"),
  "agent.send": makeEntry("supervisor", 60, "change"),
  "agent.take": makeEntry("supervisor", 600, "change"),
  "agent.accept": makeEntry("supervisor", 600, "change"),
  "agent.retry": makeEntry("supervisor", 60, "change"),
  "agent.rm": makeEntry("supervisor", 60, "change"),
  "agent.wait": makeEntry("supervisor", 60, "read"),
  "agent.got": makeEntry("supervisor", 60, "change"),
  "agent.ask": makeEntry("supervisor", 60, "change"),
  "agent.answered": makeEntry("supervisor", 60, "read"),
  "agent.later": makeEntry("supervisor", 60, "change"),
  "agent.inbox": makeEntry("supervisor", 60, "read"),
  "agent.answer": makeEntry("supervisor", 60, "change"),
  "agent.report": makeEntry("supervisor", 60, "change"),
  "agent.publish": makeEntry("supervisor", 600, "change"),
  "agent.sync": makeEntry("supervisor", 600, "change"),
  "agent.skills": makeEntry("supervisor", 60, "read"),
  "agent.skill.find": makeEntry("supervisor", 60, "read"),
  "agent.skill.show": makeEntry("supervisor", 60, "read"),
  "agent.assess": makeEntry("supervisor", 60, "change"),
};

export function limitFor(method: string): number {
  const entry = LINK_CATALOG[method];
  if (entry === undefined) {
    throw new Bug(`unknown link method: ${method}`);
  }
  if (entry.seconds === "event") {
    throw new Bug(`the event ${method} has no time limit`);
  }
  return entry.seconds * 1000;
}
