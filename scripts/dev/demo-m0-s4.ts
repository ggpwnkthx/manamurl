import { type ChildProcess, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Controller, startController } from "../../src/controller/components/start-controller";
import { runBackgroundTask } from "../../src/controller/diagnostics/background";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import { failure, type Outcome } from "../../src/shared/outcome";
import { parseSecret } from "../../src/shared/secret";

const controllerScript = fileURLToPath(new URL("./controller.ts", import.meta.url));

function writeLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

function failStep(step: number, message: string): number {
  process.stderr.write(`STEP ${step} FAILED: ${message}\n`);
  return 1;
}

function firstLine(text: string): string {
  return text.split("\n")[0] ?? "";
}

function lastLine(text: string): string {
  const lines = text.trimEnd().split("\n");
  return lines[lines.length - 1] ?? "";
}

async function main(): Promise<number> {
  const temporaryHome = mkdtempSync(join(tmpdir(), "manamurl-demo-m0-s4-"));
  const env: Record<string, string | undefined> = {
    ...process.env,
    MANAMURL_HOME: temporaryHome,
    XDG_RUNTIME_DIR: join(temporaryHome, "run"),
  };
  const controllers: Controller[] = [];
  const children: ChildProcess[] = [];
  const childDone = new Map<ChildProcess, Promise<void>>();

  function rememberController(controller: Controller): void {
    controllers.push(controller);
  }

  async function stopController(controller: Controller): Promise<void> {
    const index = controllers.indexOf(controller);
    if (index >= 0) {
      controllers.splice(index, 1);
    }
    await controller.stop();
  }

  async function runChild(args: readonly string[]): Promise<number | null> {
    const child = spawn(process.execPath, [...args], { env, stdio: "ignore" });
    children.push(child);
    const exited = new Promise<number | null>((resolve, reject) => {
      child.once("error", reject);
      child.once("close", (code) => resolve(code));
    });
    childDone.set(
      child,
      exited.then(() => undefined),
    );
    return await exited;
  }

  try {
    const firstStart = await startController({
      env,
      clock: systemClock,
      ids: systemIdSource,
    });
    if (firstStart.kind !== "success") {
      return failStep(1, firstStart.message);
    }
    const controller = firstStart.value;
    rememberController(controller);
    const logPath = join(controller.directories.state, "controller.log");
    const firstLogLine = firstLine(readFileSync(logPath, "utf8"));
    writeLine(firstLogLine);
    if (!firstLogLine.includes('"event":"controller.start"')) {
      return failStep(1, "The first log line is not the controller start.");
    }
    writeLine("STEP 1 OK: the controller started and wrote its first log line");

    const parsedSecret = parseSecret(systemIdSource.randomId(32));
    if (parsedSecret.kind !== "success") {
      return failStep(2, parsedSecret.message);
    }
    const secret = parsedSecret.value;
    controller.registry.add(secret);
    controller.logger.log({
      level: "info",
      event: "demo.secret",
      message: "The demonstration logged an entry with a secret.",
      cause: `The secret text is ${secret.reveal()}.`,
    });
    const secretLogLine = lastLine(readFileSync(logPath, "utf8"));
    writeLine(secretLogLine);
    if (!secretLogLine.includes("[secret]") || secretLogLine.includes(secret.reveal())) {
      return failStep(2, "The logged line does not hide the secret.");
    }
    writeLine("STEP 2 OK: the secret in the cause is printed as [secret]");

    const secondStart = await startController({
      env,
      clock: systemClock,
      ids: systemIdSource,
    });
    if (secondStart.kind !== "failure") {
      return failStep(3, "The second start did not fail.");
    }
    writeLine(secondStart.message);
    if (!secondStart.message.includes("The controller did not start.")) {
      return failStep(3, "The failure message is not the start failure.");
    }
    writeLine("STEP 3 OK: the second start gave the start failure message");

    const taskContext = {
      logger: controller.logger,
      problems: controller.problems,
      ids: controller.ids,
    };
    const failingTask = async (): Promise<Outcome<true>> =>
      failure("demo", "The demonstration background task failed.");
    await runBackgroundTask(taskContext, "demo", failingTask);
    await runBackgroundTask(taskContext, "demo", failingTask);
    const present = controller.problems.present();
    const taskProblem = present[0];
    if (present.length !== 1 || taskProblem === undefined) {
      return failStep(4, `Expected one problem, found ${present.length}.`);
    }
    writeLine(JSON.stringify(taskProblem));
    if (taskProblem.key !== "task:demo") {
      return failStep(4, "The one problem is not the failed background task.");
    }
    writeLine("STEP 4 OK: two failures made one problem");

    await stopController(controller);
    const childExit = await runChild([controllerScript, "--fatal"]);
    if (childExit !== 1) {
      return failStep(5, `The controller child exited with ${String(childExit)}.`);
    }
    const thirdStart = await startController({
      env,
      clock: systemClock,
      ids: systemIdSource,
    });
    if (thirdStart.kind !== "success") {
      return failStep(5, thirdStart.message);
    }
    const restarted = thirdStart.value;
    rememberController(restarted);
    const lastEnd = restarted.problems.present().find((problem) => problem.key === "last-end");
    if (lastEnd === undefined) {
      return failStep(5, "There is no last-end problem.");
    }
    writeLine(lastEnd.error.what);
    if (!lastEnd.error.what.includes("ended because of an error")) {
      return failStep(5, "The last-end problem has the wrong text.");
    }
    writeLine("STEP 5 OK: the next start reports the last end");
  } finally {
    const remaining = [...controllers];
    controllers.length = 0;
    await Promise.allSettled(remaining.map((controller) => controller.stop()));
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGTERM");
      }
    }
    await Promise.allSettled([...childDone.values()]);
    rmSync(temporaryHome, { recursive: true, force: true });
  }

  writeLine("M0-S4 DEMO PASSED");
  return 0;
}

process.exitCode = await main();
