import { expect, test } from "bun:test";
import { watch } from "node:fs";
import { join } from "node:path";
import { type FakeSsh, makeFakeSsh } from "./fake-ssh";
import { realEnvironment } from "./isolation";

const decoder = new TextDecoder();

function sshEnvironment(): Record<string, string | undefined> {
  return { ...process.env, ...realEnvironment };
}

async function runSsh(
  fake: FakeSsh,
  args: readonly string[],
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const child = Bun.spawn([join(fake.directory, "ssh"), ...args], {
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: sshEnvironment(),
  });
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { exitCode, stdout, stderr };
}

function waitForLines(
  fake: FakeSsh,
  count: number,
  child: Bun.Subprocess<"ignore", "pipe", "pipe">,
  stderrText: Promise<string>,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (error?: Error): void => {
      if (done) {
        return;
      }
      done = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      watcher.close();
      if (error === undefined) {
        resolve();
      } else {
        reject(error);
      }
    };
    const check = (): void => {
      if (fake.lines().length >= count) {
        finish();
        return;
      }
      if (child.exitCode !== null || child.signalCode !== null) {
        void stderrText.then((stderr) => {
          finish(
            new Error(
              `the fake ssh ended early with code ${child.exitCode} and signal ${child.signalCode}: ${stderr}`,
            ),
          );
        });
      }
    };
    const watcher = watch(fake.directory, check);
    timer = setTimeout(() => {
      finish(new Error(`the fake ssh did not record ${count} calls.`));
    }, 5000);
    check();
  });
}

test("TRN-3: the stand-in records, answers, refuses, asks and hangs", async () => {
  const fake = await makeFakeSsh();
  let hanging: Bun.Subprocess<"ignore", "pipe", "pipe"> | undefined;
  let terminal: Bun.Terminal | undefined;
  try {
    fake.setAction({ kind: "answer", stdout: "hello\n", exitCode: 7 });
    const answer = await runSsh(fake, ["one", "two"]);
    expect(answer.exitCode).toBe(7);
    expect(answer.stdout).toBe("hello\n");
    expect(answer.stderr).toBe("");

    fake.setAction({ kind: "refuse", stderr: "denied\n" });
    const refused = await runSsh(fake, ["refuse-arg"]);
    expect(refused.exitCode).toBe(255);
    expect(refused.stdout).toBe("");
    expect(refused.stderr).toBe("denied\n");

    const question = "password: ";
    fake.setAction({ kind: "ask", question });
    const output: string[] = [];
    let sawQuestion!: () => void;
    const questionSeen = new Promise<void>((resolve) => {
      sawQuestion = resolve;
    });
    terminal = new Bun.Terminal({
      data(_terminal, data) {
        output.push(decoder.decode(data));
        if (output.join("").includes(question)) {
          sawQuestion();
        }
      },
    });
    const asker = Bun.spawn(["setsid", "-c", join(fake.directory, "ssh"), "ask-arg"], {
      terminal,
      env: sshEnvironment(),
    });
    await Promise.race([
      questionSeen,
      asker.exited.then((code) => {
        throw new Error(
          `the fake ssh ended before its question with code ${code}: ${output.join("")}`,
        );
      }),
    ]);
    terminal.write("an answer\n");
    const askExitCode = await asker.exited;
    expect(askExitCode).toBe(0);
    expect(output.join("")).toContain(question);
    terminal.close();
    terminal = undefined;

    fake.setAction({ kind: "hang" });
    hanging = Bun.spawn([join(fake.directory, "ssh"), "hang-arg"], {
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      env: sshEnvironment(),
    });
    const stderrText = new Response(hanging.stderr).text();
    await waitForLines(fake, 4, hanging, stderrText);
    expect(hanging.exitCode).toBeNull();
    expect(hanging.signalCode).toBeNull();
    hanging.kill("SIGTERM");
    await hanging.exited;
    expect(hanging.signalCode).toBe("SIGTERM");
    hanging = undefined;

    expect(fake.lines()).toEqual([["one", "two"], ["refuse-arg"], ["ask-arg"], ["hang-arg"]]);
  } finally {
    if (hanging !== undefined && hanging.exitCode === null && hanging.signalCode === null) {
      hanging.kill("SIGKILL");
      await hanging.exited;
    }
    terminal?.close();
    await fake.remove();
  }
});
