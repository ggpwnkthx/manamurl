import { startWorkspace } from "../../../controller/lifecycle/start";
import { failure, success, unknown } from "../../../shared/outcome";
import { makeLifecycleBench } from "../../lifecycle-bench";
import { defaultScript } from "../../test-supervisor";

const argv = process.argv.slice(2);
const directory = argv[0];
if (directory === undefined) {
  process.stderr.write("usage: controller-child.ts <directory> [--hold <word>] start <id>\n");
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
if (command !== "start" || workspaceId === undefined) {
  process.stderr.write("usage: controller-child.ts <directory> [--hold <word>] start <id>\n");
  process.exit(1);
}

const bench = await makeLifecycleBench({
  directory,
  steps: [
    {
      name: "containers",
      run: async (context) => {
        const result = await context.host.engine.change(["create", "x"]);
        switch (result.kind) {
          case "success":
            return success(true);
          case "failure":
            return failure(result.reason, result.message, result.externalText);
          case "unknown":
            return unknown(result.cause, result.message, result.externalText);
          default:
            return unknown("no_answer", "the engine change has no result");
        }
      },
    },
  ],
});

if (holdWord !== undefined) {
  bench.setSupervisor(defaultScript({ answers: { [holdWord]: [{ silent: true }] } }));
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
void startWorkspace(bench.deps, workspaceId, "first_start").then(() => {
  printState();
});

await new Promise(() => {});
