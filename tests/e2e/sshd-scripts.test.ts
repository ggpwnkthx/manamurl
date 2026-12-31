import { afterEach, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { listenOnFreePort } from "../../src/testing/free-port";
import { realEnvironment } from "../../src/testing/isolation";
import { runProgram } from "../../src/testing/run-program";

const START_SCRIPT = resolve(import.meta.dir, "../../scripts/e2e/sshd-start.sh");
const STOP_SCRIPT = resolve(import.meta.dir, "../../scripts/e2e/sshd-stop.sh");
const ENTRY_PATTERN = /^podman@ssh:\/\/[^@]+@127\.0\.0\.1:\d+$/;

type Context = {
  base: string;
  directory: string;
  home: string;
  port: number;
};

const contexts: Context[] = [];

afterEach(async () => {
  for (const context of contexts.splice(0)) {
    await runProgram(["sh", STOP_SCRIPT], { env: scriptEnvironment(context) });
    await rm(context.base, { recursive: true, force: true });
  }
});

function scriptEnvironment(
  context: Context,
  directory = context.directory,
): Record<string, string> {
  return {
    ...process.env,
    ...realEnvironment,
    HOME: context.home,
    MANAMURL_E2E_SSHD_DIR: directory,
    MANAMURL_E2E_SSHD_PORT: String(context.port),
  };
}

function processArguments(pid: number | string): string {
  const result = Bun.spawnSync(["ps", "-o", "args=", "-p", String(pid)]);
  return new TextDecoder().decode(result.stdout);
}

async function makeContext(): Promise<Context> {
  const base = await mkdtemp(join(tmpdir(), "manamurl-sshd-scripts-"));
  const listener = await listenOnFreePort();
  const port = listener.port;
  await listener.close();
  const context = {
    base,
    directory: join(base, "sshd"),
    home: join(base, "home"),
    port,
  };
  contexts.push(context);
  return context;
}

function requireSuccess(
  result: Awaited<ReturnType<typeof runProgram>>,
  action: string,
): { exitCode: number; stdout: string; stderr: string } {
  if (result.kind !== "success") {
    throw new Error(`${action} failed: ${result.message}`);
  }
  if (result.value.exitCode !== 0) {
    throw new Error(
      `${action} exited with ${result.value.exitCode}: ${result.value.stderr || result.value.stdout}`,
    );
  }
  return result.value;
}

async function startServer(context: Context): Promise<{ entry: string; stdout: string }> {
  const result = requireSuccess(
    await runProgram(["sh", START_SCRIPT], { env: scriptEnvironment(context) }),
    "start script",
  );
  const lines = result.stdout.split("\n").filter((line) => line !== "");
  expect(lines).toHaveLength(1);
  const entry = lines[0] ?? "";
  expect(entry).toMatch(ENTRY_PATTERN);
  expect(entry).toBe(`podman@ssh://${localUser()}@127.0.0.1:${context.port}`);
  return { entry, stdout: result.stdout };
}

function localUser(): string {
  const fromEnvironment = process.env.USER;
  if (fromEnvironment !== undefined && fromEnvironment !== "") {
    return fromEnvironment;
  }
  const fromId = Bun.spawnSync(["id", "-un"]);
  return new TextDecoder().decode(fromId.stdout).trim();
}

test("TST-10: the start script prints an entry for a server that answers", async () => {
  const context = await makeContext();
  const sleeper = Bun.spawn(["sleep", "30"], {
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
  });
  try {
    await mkdir(context.directory, { recursive: true });
    await writeFile(join(context.directory, "sshd.pid"), `${sleeper.pid}\n`);
    await startServer(context);
    const serverPid = (await readFile(join(context.directory, "sshd.pid"), "utf8")).trim();
    expect(serverPid).not.toBe(String(sleeper.pid));
    expect(serverPid).toMatch(/^\d+$/);
    expect(processArguments(serverPid)).toContain(join(context.directory, "sshd_config"));
    expect(() => process.kill(sleeper.pid, 0)).not.toThrow();

    const ssh = join(context.directory, "bin", "ssh");
    const result = requireSuccess(
      await runProgram([ssh, "127.0.0.1", "echo", "ok"], { env: scriptEnvironment(context) }),
      "ssh command",
    );
    expect(result.stdout.trim()).toBe("ok");
  } finally {
    sleeper.kill();
    await sleeper.exited;
  }
});

test("TST-10: a second start gives the same entry", async () => {
  const context = await makeContext();
  const first = await startServer(context);
  const pidFile = join(context.directory, "sshd.pid");
  const firstPid = (await readFile(pidFile, "utf8")).trim();
  expect(firstPid).toMatch(/^\d+$/);
  expect(processArguments(firstPid)).toContain(join(context.directory, "sshd_config"));

  const second = await startServer(context);
  expect(second.entry).toBe(first.entry);
  expect(second.stdout).toBe(first.stdout);
  expect((await readFile(pidFile, "utf8")).trim()).toBe(firstPid);
});

test("TST-10: the stop script leaves nothing", async () => {
  const context = await makeContext();
  const { entry } = await startServer(context);
  const port = Number(entry.slice(entry.lastIndexOf(":") + 1));

  requireSuccess(
    await runProgram(["sh", STOP_SCRIPT], { env: scriptEnvironment(context) }),
    "stop script",
  );

  let refused: unknown;
  try {
    const socket = await Bun.connect({
      hostname: "127.0.0.1",
      port,
      socket: {
        data() {
          return;
        },
      },
    });
    socket.close();
  } catch (error) {
    refused = error;
  }
  expect(refused).toBeInstanceOf(Error);
  if (typeof refused === "object" && refused !== null && "code" in refused) {
    expect(refused.code).toBe("ECONNREFUSED");
  } else {
    throw new Error("the connection did not give ECONNREFUSED");
  }
  expect(existsSync(context.directory)).toBe(false);

  const sleeper = Bun.spawn(["sleep", "30"], {
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
  });
  try {
    const stale = join(context.base, "stale");
    await mkdir(stale);
    await writeFile(join(stale, "sshd_config"), "# stale\n");
    await writeFile(join(stale, "sshd.pid"), `${sleeper.pid}\n`);
    const staleStop = requireSuccess(
      await runProgram(["sh", STOP_SCRIPT], { env: scriptEnvironment(context, stale) }),
      "stop script with a stale process",
    );
    expect(staleStop.stdout).toBe("");
    expect(staleStop.stderr).toBe("");
    expect(existsSync(stale)).toBe(false);
    expect(() => process.kill(sleeper.pid, 0)).not.toThrow();

    const foreign = join(context.base, "foreign");
    await mkdir(foreign);
    await writeFile(join(foreign, "other"), "x\n");
    const foreignStop = await runProgram(["sh", STOP_SCRIPT], {
      env: scriptEnvironment(context, foreign),
    });
    if (foreignStop.kind !== "success") {
      throw new Error(`stop script failed: ${foreignStop.message}`);
    }
    expect(foreignStop.value.exitCode).toBe(1);
    expect(foreignStop.value.stderr).toBe(`${foreign} is not a directory of sshd-start.sh\n`);
    expect(existsSync(foreign)).toBe(true);
  } finally {
    sleeper.kill();
    await sleeper.exited;
  }
});
