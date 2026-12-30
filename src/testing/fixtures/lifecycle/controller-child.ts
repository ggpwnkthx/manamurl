import { startWorkspace } from "../../../controller/lifecycle/start";
import { stopWorkspace } from "../../../controller/lifecycle/stop";
import { makeLifecycleBench } from "../../lifecycle-bench";
import { defaultScript, type ScriptedAnswer } from "../../test-supervisor";

const argv = process.argv.slice(2);
const directory = argv[0];
if (directory === undefined) {
  process.stderr.write(
    "usage: controller-child.ts <directory> [--hold <word>] start|stop <id>\n",
  );
  process.exit(1);
}

let index = 1;
let holdWord: string | undefined;
if (argv[index] === "--hold") {
  holdWord = argv[index + 1];
  index += 2;
}
const command = argv[index];
const workspaceId = argv[index + 1];
if ((command !== "start" && command !== "stop") || workspaceId === undefined) {
  process.stderr.write(
    "usage: controller-child.ts <directory> [--hold <word>] start|stop <id>\n",
  );
  process.exit(1);
}

const bench = await makeLifecycleBench({ directory });

if (holdWord !== undefined) {
  const defaultAnswers: Record<string, ScriptedAnswer[]> = {
    "repo.init": [
      {
        ok: {
          state: "done",
          result: { head: "0".repeat(40), made: true },
        },
      },
    ],
    "term.open": [{ ok: { state: "done", result: true } }],
    "supervisor.log": [{ ok: { text: "" } }],
  };
  bench.setSupervisor(
    defaultScript({ answers: { ...defaultAnswers, [holdWord]: [{ silent: true }] } }),
  );
  bench.engine.hold([holdWord]);
}

process.stdout.write("ready\n");

let lastState: string | undefined;
function printState(): void {
  try {
    const state = bench.read(workspaceId).state;
    if (state !== lastState) {
      lastState = state;
      process.stdout.write(`state ${state}\n`);
    }
  } catch (error) {
    void error;
  }
}

let heldPrinted = false;
let checkingHold = false;
async function checkHeld(): Promise<void> {
  if (holdWord === undefined || heldPrinted || checkingHold) {
    return;
  }
  checkingHold = true;
  try {
    const calls = bench.engine.calls();
    if (calls.some((call) => call[0] === holdWord)) {
      heldPrinted = true;
      process.stdout.write("held\n");
      return;
    }
    const received = await bench.received();
    if (received.some((call) => call.method === holdWord)) {
      heldPrinted = true;
      process.stdout.write("held\n");
    }
  } finally {
    checkingHold = false;
  }
}

setInterval(() => {
  printState();
  void checkHeld();
}, 5);

printState();
const running =
  command === "start"
    ? startWorkspace(bench.deps, workspaceId, "first_start")
    : stopWorkspace(bench.deps, workspaceId);
void running.then(() => {
  printState();
});

await new Promise(() => {});
