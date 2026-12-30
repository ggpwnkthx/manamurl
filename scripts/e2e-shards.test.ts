import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { realEnvironment } from "../src/testing/isolation";
import {
  chooseE2eRunMode,
  chooseRealPodman,
  chooseWorkerCount,
  createFileQueue,
  EXCLUSIVE_FILES,
  MINIMUM_PARALLEL_PODMAN_MAJOR,
  parsePodmanMajorVersion,
  parseShardArguments,
  resetCommands,
  runnerCommandTexts,
  splitExclusive,
  takeNextFile,
  testCommand,
  wrapperScript,
} from "./e2e-shards";

function requireSuccess<T, R extends string>(
  result:
    | { readonly kind: "success"; readonly value: T }
    | { readonly kind: "failure"; readonly reason: R; readonly message: string }
    | { readonly kind: "unknown"; readonly message: string },
): T {
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value;
}

test("the shard arguments have their defaults", () => {
  const options = requireSuccess(parseShardArguments([], "/repo"));
  expect(options).toEqual({
    jobs: 4,
    jobsGiven: false,
    store: "/tmp/manamurl-e2e-shards",
    logs: "/tmp/manamurl-e2e-shards/logs",
    reset: false,
    files: undefined,
  });
});

test("the shard arguments accept options and files", () => {
  const options = requireSuccess(
    parseShardArguments(
      [
        "--jobs",
        "16",
        "--store",
        "stores",
        "--logs",
        "logs",
        "--reset",
        "tests/e2e/settings.test.ts",
        "tests/e2e/forwards.test.ts",
      ],
      "/repo",
    ),
  );
  expect(options).toEqual({
    jobs: 16,
    jobsGiven: true,
    store: "/repo/stores",
    logs: "/repo/logs",
    reset: true,
    files: ["tests/e2e/settings.test.ts", "tests/e2e/forwards.test.ts"],
  });
  const defaultsWithStore = requireSuccess(
    parseShardArguments(["--store", "/tmp/a", "--jobs", "1"], "/repo"),
  );
  expect(defaultsWithStore.logs).toBe("/tmp/a/logs");
  expect(defaultsWithStore.jobs).toBe(1);
});

test("the shard arguments take the job count from the environment when --jobs is absent", () => {
  expect(requireSuccess(parseShardArguments([], "/repo", "8")).jobs).toBe(8);
  expect(requireSuccess(parseShardArguments([], "/repo", "1")).jobs).toBe(1);
  expect(requireSuccess(parseShardArguments([], "/repo", "16")).jobs).toBe(16);
});

test("the shard arguments give --jobs precedence over the job count environment", () => {
  expect(requireSuccess(parseShardArguments(["--jobs", "3"], "/repo", "8")).jobs).toBe(3);
  expect(requireSuccess(parseShardArguments(["--jobs", "3"], "/repo", "invalid")).jobs).toBe(3);
});

test("the shard arguments record whether the job count was given", () => {
  expect(requireSuccess(parseShardArguments([], "/repo")).jobsGiven).toBe(false);
  expect(requireSuccess(parseShardArguments(["--jobs", "1"], "/repo")).jobsGiven).toBe(true);
  expect(requireSuccess(parseShardArguments([], "/repo", "2")).jobsGiven).toBe(true);
  expect(requireSuccess(parseShardArguments(["--jobs", "3"], "/repo", "8")).jobsGiven).toBe(true);
});

test("the podman version parser reads the major version from the version output", () => {
  expect(MINIMUM_PARALLEL_PODMAN_MAJOR).toBe(6);
  expect(parsePodmanMajorVersion("podman version 6.2.1")).toBe(6);
  expect(parsePodmanMajorVersion("podman version 4.9.3")).toBe(4);
  expect(parsePodmanMajorVersion("podman version 10.1.0\n")).toBe(10);
  expect(parsePodmanMajorVersion("  Podman version 6.0.0  ")).toBe(6);
  expect(parsePodmanMajorVersion("podman version 6")).toBe(6);
});

test("the podman version parser gives undefined for text without a version", () => {
  expect(parsePodmanMajorVersion("")).toBeUndefined();
  expect(parsePodmanMajorVersion("podman version unknown")).toBeUndefined();
  expect(parsePodmanMajorVersion("command not found")).toBeUndefined();
  expect(parsePodmanMajorVersion("podman version 6.2.1")).not.toBeUndefined();
});

test("the worker count is lowered to one for an unknown podman version", () => {
  expect(chooseWorkerCount(4, false, undefined)).toEqual({ jobs: 1, lowered: true });
});

test("the worker count is lowered to one for an older podman major version", () => {
  for (const major of [1, 4, 5]) {
    expect(chooseWorkerCount(4, false, major)).toEqual({ jobs: 1, lowered: true });
  }
});

test("the worker count stays at the default for podman 6 or newer", () => {
  expect(chooseWorkerCount(4, false, 6)).toEqual({ jobs: 4, lowered: false });
  expect(chooseWorkerCount(4, false, 7)).toEqual({ jobs: 4, lowered: false });
});

test("the worker count stays at one without lowering when it is already one", () => {
  expect(chooseWorkerCount(1, false, undefined)).toEqual({ jobs: 1, lowered: false });
  expect(chooseWorkerCount(1, false, 4)).toEqual({ jobs: 1, lowered: false });
});

test("a given worker count wins even with an old or unknown podman", () => {
  expect(chooseWorkerCount(4, true, 4)).toEqual({ jobs: 4, lowered: false });
  expect(chooseWorkerCount(2, true, undefined)).toEqual({ jobs: 2, lowered: false });
  expect(chooseWorkerCount(6, true, 5)).toEqual({ jobs: 6, lowered: false });
  expect(chooseWorkerCount(4, true, 6)).toEqual({ jobs: 4, lowered: false });
});

test("the shard arguments refuse an invalid job count in the environment", () => {
  for (const value of ["0", "17", "-1", "1.5", "many", ""]) {
    const result = parseShardArguments([], "/repo", value);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("bad_argument");
      expect(result.message).toContain("MANAMURL_E2E_JOBS");
    }
  }
});

test("the shard arguments refuse a job count outside 1 to 16", () => {
  for (const value of ["0", "17", "-1", "1.5", "many", ""]) {
    const result = parseShardArguments(["--jobs", value], "/repo");
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("bad_argument");
      expect(result.message).toContain("--jobs");
    }
  }
  expect(parseShardArguments(["--jobs"], "/repo").kind).toBe("failure");
  expect(parseShardArguments(["--store"], "/repo").kind).toBe("failure");
  expect(parseShardArguments(["--logs"], "/repo").kind).toBe("failure");
  expect(parseShardArguments(["--unknown"], "/repo").kind).toBe("failure");
});

test("the shard arguments refuse a store at or below /dev", () => {
  for (const store of ["/dev", "/dev/shm/store", "/dev/../dev/store"]) {
    const result = parseShardArguments(["--store", store], "/repo");
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("forbidden_store");
      expect(result.message).toContain("/dev");
    }
  }
  const relative = parseShardArguments(["--store", "dev/store"], "/");
  expect(relative.kind).toBe("failure");
  expect(requireSuccess(parseShardArguments(["--store", "/devices/store"], "/repo")).store).toBe(
    "/devices/store",
  );
});

test("the run mode is sharded for the default target and podman on this machine", () => {
  expect(chooseE2eRunMode(undefined)).toEqual({ kind: "sharded" });
  expect(chooseE2eRunMode("")).toEqual({ kind: "sharded" });
  expect(chooseE2eRunMode("podman@local")).toEqual({ kind: "sharded" });
  expect(chooseE2eRunMode("podman@local,podman@local")).toEqual({ kind: "sharded" });
  expect(chooseE2eRunMode(" , podman@local , ")).toEqual({ kind: "sharded" });
});

test("the run mode is serial for a docker target", () => {
  expect(chooseE2eRunMode("docker@local")).toEqual({
    kind: "serial",
    target: "docker@local",
  });
});

test("the run mode is serial for a target with ssh", () => {
  expect(chooseE2eRunMode("podman@ssh://user@host")).toEqual({
    kind: "serial",
    target: "podman@ssh://user@host",
  });
});

test("the run mode is serial when a list has a target that is not podman on this machine", () => {
  expect(chooseE2eRunMode("podman@local,docker@local")).toEqual({
    kind: "serial",
    target: "docker@local",
  });
  expect(chooseE2eRunMode("podman@local,podman@ssh://user@host")).toEqual({
    kind: "serial",
    target: "podman@ssh://user@host",
  });
});

test("the run mode is serial for a value that is not a test target", () => {
  expect(chooseE2eRunMode("container@local")).toEqual({
    kind: "serial",
    target: "container@local",
  });
  expect(chooseE2eRunMode("podman@local, container@local")).toEqual({
    kind: "serial",
    target: "container@local",
  });
});

test("the runner starts outside the test runner", async () => {
  const child = Bun.spawn(["bun", "scripts/e2e-shards.ts", "--jobs", "0"], {
    cwd: resolve(import.meta.dir, ".."),
    env: { ...process.env, ...realEnvironment },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  expect(exitCode).toBe(2);
  expect(stderr).toContain("--jobs");
  expect(stderr).not.toContain("outside of the test runner");
  expect(stdout).not.toContain("outside of the test runner");
});

test("the wrapper script has absolute paths and only the two store options", () => {
  const script = wrapperScript("/usr/bin/podman", "/tmp/manamurl-e2e-shards", 2);
  expect(script).toBe(
    [
      "#!/bin/sh",
      'exec /usr/bin/podman --root /tmp/manamurl-e2e-shards/w2/root --runroot /tmp/manamurl-e2e-shards/w2/run "$@"',
      "",
    ].join("\n"),
  );
  const lines = script.trimEnd().split("\n");
  expect(lines).toHaveLength(2);
  expect(lines[0]).toBe("#!/bin/sh");
  const execLine = lines[1] ?? "";
  expect(execLine.startsWith("exec /")).toBe(true);
  expect(execLine).toContain(" --root /tmp/manamurl-e2e-shards/w2/root ");
  expect(execLine).toContain(" --runroot /tmp/manamurl-e2e-shards/w2/run ");
  expect(execLine.endsWith(' "$@"')).toBe(true);
});

test("the reset commands touch only their own worker store", () => {
  expect(resetCommands("/usr/bin/podman", "/tmp/manamurl-e2e-shards", 3)).toEqual([
    [
      "/usr/bin/podman",
      "--root",
      "/tmp/manamurl-e2e-shards/w3/root",
      "--runroot",
      "/tmp/manamurl-e2e-shards/w3/run",
      "rm",
      "--all",
      "--force",
    ],
    ["/usr/bin/podman", "unshare", "rm", "-rf", "/tmp/manamurl-e2e-shards/w3"],
  ]);
});

test("no command of the runner contains system reset or sudo", () => {
  const texts = runnerCommandTexts("/usr/bin/podman", "/tmp/manamurl-e2e-shards", 4, [
    "tests/e2e/settings.test.ts",
    "tests/e2e/forwards.test.ts",
  ]);
  expect(texts.length).toBeGreaterThan(0);
  for (const text of texts) {
    expect(text.toLowerCase()).not.toContain("system reset");
    expect(text.toLowerCase()).not.toContain("sudo");
  }
  expect(testCommand("tests/e2e/settings.test.ts")).toEqual([
    "bun",
    "test",
    "tests/e2e/settings.test.ts",
  ]);
});

test("the real podman is the first one in PATH outside the store", () => {
  const store = "/tmp/manamurl-e2e-shards";
  const runnable = new Set([
    `${store}/w1/bin/podman`,
    "/opt/another/bin/podman",
    "/usr/bin/podman",
  ]);
  const asked: string[] = [];
  const chosen = chooseRealPodman(`${store}/w1/bin:/opt/another/bin:/usr/bin`, store, (path) => {
    asked.push(path);
    return runnable.has(path);
  });
  expect(chosen).toBe("/opt/another/bin/podman");
  expect(asked).not.toContain(`${store}/w1/bin/podman`);

  const skippedMissing = chooseRealPodman(
    `/tmp/other/bin:${store}/w1/bin:/usr/bin`,
    store,
    (path) => path === "/usr/bin/podman",
  );
  expect(skippedMissing).toBe("/usr/bin/podman");
  expect(
    chooseRealPodman(`${store}/w1/bin`, store, (path) => path === `${store}/w1/bin/podman`),
  ).toBeUndefined();
});

test("the files that need the machine alone are split from the parallel files", () => {
  expect(EXCLUSIVE_FILES).toEqual(["tests/e2e/engine-input.test.ts"]);
  const files = [
    "tests/e2e/settings.test.ts",
    "tests/e2e/engine-input.test.ts",
    "tests/e2e/forwards.test.ts",
  ];
  const original = [...files];
  expect(splitExclusive(files)).toEqual({
    parallel: ["tests/e2e/settings.test.ts", "tests/e2e/forwards.test.ts"],
    exclusive: ["tests/e2e/engine-input.test.ts"],
  });
  expect(files).toEqual(original);
  expect(splitExclusive(["tests/e2e/settings.test.ts"])).toEqual({
    parallel: ["tests/e2e/settings.test.ts"],
    exclusive: [],
  });
  expect(splitExclusive(["tests/e2e/engine-input.test.ts"])).toEqual({
    parallel: [],
    exclusive: ["tests/e2e/engine-input.test.ts"],
  });
});

test("the queue gives each file to exactly one worker", () => {
  const files = ["a.test.ts", "b.test.ts", "c.test.ts", "d.test.ts", "e.test.ts"];
  const initial = createFileQueue(files);
  let queue = initial;
  const perWorker = [[], [], []] as string[][];
  for (;;) {
    let tookAny = false;
    for (let worker = 0; worker < perWorker.length; worker++) {
      const step = takeNextFile(queue);
      queue = step.queue;
      if (step.file === undefined) {
        break;
      }
      tookAny = true;
      perWorker[worker]?.push(step.file);
    }
    if (!tookAny) {
      break;
    }
  }
  const assigned = perWorker.flat();
  expect(assigned.slice().sort()).toEqual(files.slice().sort());
  expect(new Set(assigned).size).toBe(files.length);
  expect(assigned.length).toBe(files.length);
  expect(new Set(perWorker.map((entries) => entries.join("\n"))).size).toBe(perWorker.length);

  const untouched = createFileQueue(files);
  const first = takeNextFile(untouched);
  expect(first.file).toBe("a.test.ts");
  expect(untouched.next).toBe(0);
  expect(takeNextFile(first.queue).file).toBe("b.test.ts");
});
