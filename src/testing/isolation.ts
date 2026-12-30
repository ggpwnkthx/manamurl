import { afterAll, beforeAll } from "bun:test";
import { randomBytes } from "node:crypto";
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

const REAL_ENVIRONMENT_NAMES = [
  "HOME",
  "PATH",
  "XDG_RUNTIME_DIR",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "XDG_STATE_HOME",
] as const;

export const realEnvironment: Readonly<Record<string, string>> = Object.fromEntries(
  REAL_ENVIRONMENT_NAMES.flatMap((name) => {
    const value = process.env[name];
    return value === undefined ? [] : [[name, value]];
  }),
);

const MINIMUM_FREE_BYTES = 256 * 1024 * 1024;
const SHARED_MEMORY_DIRECTORY = "/dev/shm";

// The type number that statfs gives for a file system in memory (tmpfs).
const MEMORY_FILE_SYSTEM_TYPE = 0x01021994;

// The store syncs each write. On a disk that costs some milliseconds for each write, in memory
// nearly nothing: the unit suite is about 7 times faster (conventions section 6.2).
function chooseBaseDirectory(): string {
  for (const candidate of [SHARED_MEMORY_DIRECTORY, "/tmp"]) {
    if (!existsSync(candidate)) {
      continue;
    }
    const stats = statfsSync(candidate);
    if (
      Number(stats.type) === MEMORY_FILE_SYSTEM_TYPE &&
      stats.bavail * stats.bsize >= MINIMUM_FREE_BYTES
    ) {
      return candidate;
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
  process.env.MANAMURL_MACHINE_VALUE = randomBytes(16).toString("hex");
  process.env.HOME = home;
  process.env.XDG_RUNTIME_DIR = runtime;
  // Each os.tmpdir() of a test and of its child processes is in memory too, if there is such a place.
  process.env.TMPDIR = chooseBaseDirectory();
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
