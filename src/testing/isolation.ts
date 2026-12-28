import { afterAll, beforeAll, setDefaultTimeout } from "bun:test";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statfsSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MINIMUM_FREE_BYTES = 256 * 1024 * 1024;
const SHARED_MEMORY_DIRECTORY = "/dev/shm";

function chooseBaseDirectory(): string {
  if (existsSync(SHARED_MEMORY_DIRECTORY)) {
    const stats = statfsSync(SHARED_MEMORY_DIRECTORY);
    if (stats.bavail * stats.bsize >= MINIMUM_FREE_BYTES) {
      return SHARED_MEMORY_DIRECTORY;
    }
  }
  return tmpdir();
}

function writeEngineScript(path: string, logPath: string): void {
  const contents = `#!/bin/sh\nprintf '%s\\n' "$*" >> "${logPath}"\nexit 127\n`;
  writeFileSync(path, contents, { mode: 0o755 });
  chmodSync(path, 0o755);
}

export function setUpIsolation(): string {
  const directory = mkdtempSync(join(chooseBaseDirectory(), "manamurl-test-"));
  const manamurlHome = join(directory, "manamurl");
  const home = join(directory, "home");
  const runtime = join(directory, "runtime");
  const bin = join(directory, "bin");
  mkdirSync(manamurlHome);
  mkdirSync(home);
  mkdirSync(runtime);
  mkdirSync(bin);
  const logPath = join(directory, "engine-calls.log");
  writeEngineScript(join(bin, "podman"), logPath);
  writeEngineScript(join(bin, "docker"), logPath);

  process.env.MANAMURL_HOME = manamurlHome;
  process.env.HOME = home;
  process.env.XDG_RUNTIME_DIR = runtime;
  process.env.GIT_CONFIG_GLOBAL = "/dev/null";
  process.env.GIT_CONFIG_SYSTEM = "/dev/null";
  delete process.env.XDG_CONFIG_HOME;
  delete process.env.XDG_STATE_HOME;
  delete process.env.XDG_DATA_HOME;
  const currentPath = process.env.PATH;
  process.env.PATH = currentPath === undefined ? bin : `${bin}:${currentPath}`;

  return directory;
}

export function tearDownIsolation(dir: string): void {
  const logPath = join(dir, "engine-calls.log");
  let firstLine: string | undefined;
  if (existsSync(logPath)) {
    const contents = readFileSync(logPath, "utf8");
    firstLine = contents.split("\n")[0] ?? "";
  }
  rmSync(dir, { recursive: true, force: true });
  if (firstLine !== undefined) {
    throw new Error(`An engine was called during a unit test: ${firstLine}`);
  }
}

// The limit of each test. 5 s, the default of the runner, is too short for a test that starts a child
// process or opens the store several times while other sessions use the machine. It is not a
// measurement (docs/build/conventions.md section 6.2).
setDefaultTimeout(30000);

let isolationDirectory: string | undefined;

beforeAll(() => {
  isolationDirectory = setUpIsolation();
});

afterAll(() => {
  const directory = isolationDirectory;
  isolationDirectory = undefined;
  if (directory !== undefined) {
    tearDownIsolation(directory);
  }
});
