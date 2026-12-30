import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export type ScriptedAnswer =
  | { ok: unknown }
  | { error: string }
  | { silent: true }
  | { raw: string }
  | { afterMs: number; ok: unknown }
  | { exit: number };

export type ScriptedStep =
  | { request: string; params: unknown }
  | { event: string; data: unknown }
  | { raw: string }
  | { frame: { kind: number; channel: number; payload: string } };

export type SupervisorScript = {
  protocol: number;
  instance: string;
  supports: string[];
  needs: string[];
  answers: Record<string, ScriptedAnswer[]>;
  onStart?: ScriptedStep[];
};

export type TestSupervisor = {
  argv: string[];
  received(): Promise<{ method: string; id: number; params: unknown }[]>;
  answers(): Promise<unknown[]>;
  send(step: ScriptedStep): Promise<void>;
  stop(): Promise<void>;
};

const SCRIPT_FILE = "script.json";
const RECORDS_FILE = "records.jsonl";
const CONTROL_SOCKET = "control.sock";

export function defaultScript(change?: Partial<SupervisorScript>): SupervisorScript {
  const protocol = change?.protocol ?? 1;
  const instance = change?.instance ?? "a".repeat(32);
  const supports = change?.supports ?? [];
  const needs = change?.needs ?? [];
  const defaultAnswers: Record<string, ScriptedAnswer[]> = {
    hello: [
      {
        ok: {
          protocol,
          instance,
          revision: 0,
          supports,
          needs,
        },
      },
    ],
    ping: [{ ok: "pong" }],
    "supervisor.report": [
      {
        ok: {
          capEff: "0000000000000000",
          capBnd: "0000000000000000",
          noNewPrivs: "1",
          seccomp: "2",
        },
      },
    ],
  };
  const answers = { ...defaultAnswers, ...(change?.answers ?? {}) };
  return {
    protocol,
    instance,
    supports,
    needs,
    answers,
    ...(change?.onStart === undefined ? {} : { onStart: change.onStart }),
  };
}

export async function startTestSupervisor(script: SupervisorScript): Promise<TestSupervisor> {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-supervisor-"));
  writeFileSync(join(directory, SCRIPT_FILE), JSON.stringify(script));
  const mainPath = resolve(import.meta.dir, "test-supervisor-main.ts");
  const argv = [process.execPath, mainPath, directory];

  return {
    argv,
    async received() {
      return readRecords(directory)
        .filter((record) => record.type === "request")
        .map((record) => ({
          method: String(record.method),
          id: Number(record.id),
          params: record.params,
        }));
    },
    async answers() {
      return readRecords(directory)
        .filter((record) => record.type === "response")
        .map((record) => record.response);
    },
    async send(step) {
      await sendStepToSocket(join(directory, CONTROL_SOCKET), step);
    },
    async stop() {
      if (!existsSync(directory)) {
        return;
      }
      const pids = readPids(directory);
      for (const pid of pids) {
        signalProcess(pid, "SIGTERM");
      }
      const deadline = Date.now() + 2000;
      while (Date.now() < deadline && pids.some(isAlive)) {
        await new Promise((resolveWait) => setTimeout(resolveWait, 10));
      }
      for (const pid of pids) {
        if (isAlive(pid)) {
          signalProcess(pid, "SIGKILL");
        }
      }
      rmSync(directory, { recursive: true, force: true });
    },
  };
}

function readRecords(directory: string): Array<Record<string, unknown>> {
  const path = join(directory, RECORDS_FILE);
  if (!existsSync(path)) {
    return [];
  }
  const records: Array<Record<string, unknown>> = [];
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (line.trim() === "") {
      continue;
    }
    try {
      const parsed: unknown = JSON.parse(line);
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        records.push(parsed as Record<string, unknown>);
      }
    } catch (error) {
      void error;
    }
  }
  return records;
}

function sendStepToSocket(socketPath: string, step: ScriptedStep): Promise<void> {
  const encoded = JSON.stringify(step);
  const deadline = Date.now() + 5000;
  return new Promise((resolveSend, rejectSend) => {
    const attempt = (): void => {
      const socket = createConnection(socketPath);
      let settled = false;
      let retried = false;
      let text = "";
      socket.setEncoding("utf8");
      socket.on("connect", () => {
        socket.write(`${encoded}\n`);
      });
      socket.on("data", (chunk: string) => {
        text += chunk;
        if (text.includes("\n")) {
          settled = true;
          socket.end();
          resolveSend();
        }
      });
      socket.on("end", () => {
        if (!settled) {
          settled = true;
          resolveSend();
        }
      });
      socket.on("error", (error) => {
        if (settled || retried) {
          return;
        }
        retried = true;
        socket.destroy();
        if (Date.now() < deadline) {
          setTimeout(attempt, 10);
        } else {
          settled = true;
          rejectSend(error);
        }
      });
    };
    attempt();
  });
}

function readPids(directory: string): number[] {
  const pids: number[] = [];
  for (const name of readdirSync(directory)) {
    if (!/^process-\d+\.pid$/.test(name)) {
      continue;
    }
    const pid = Number(readFileSync(join(directory, name), "utf8").trim());
    if (Number.isInteger(pid) && pid > 0) {
      pids.push(pid);
    }
  }
  return pids;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    void error;
    return false;
  }
}

function signalProcess(pid: number, signal: "SIGTERM" | "SIGKILL"): void {
  try {
    process.kill(pid, signal);
  } catch (error) {
    void error;
  }
}
