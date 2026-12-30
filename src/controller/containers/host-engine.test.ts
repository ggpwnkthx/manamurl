import { expect, test } from "bun:test";
import { watch } from "node:fs";
import { dirname } from "node:path";
import { known, notKnown } from "../../shared/known";
import { success } from "../../shared/outcome";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { TestClock } from "../../testing/test-clock";
import type { EngineFacts } from "../hosts/engine-facts";
import type { SystemFacts } from "../hosts/system-facts";
import type { ByteProcess } from "../transport/host-command";
import { type HostEngineFacts, hostEngineFacts, openHostEngine } from "./host-engine";

const HOST_FACTS: HostEngineFacts = {
  engine: "podman",
  version: "5.7.0",
  architecture: "x86_64",
  seccomp: "yes",
  appArmor: "no",
};

function accessFor(engine: FakeEngine, clock: TestClock): Parameters<typeof openHostEngine>[0] {
  return {
    kind: "podman",
    program: engine.program,
    route: { kind: "local" },
    clock,
  };
}

function waitForCalls(engine: FakeEngine, count: number): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (): void => {
      if (done) {
        return;
      }
      done = true;
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      watcher.close();
      resolvePromise();
    };
    const watcher = watch(dirname(engine.program), () => {
      if (engine.calls().length >= count) {
        finish();
      }
    });
    timer = setTimeout(() => {
      if (done) {
        return;
      }
      done = true;
      watcher.close();
      reject(new Error(`The fake engine did not record ${count} calls.`));
    }, 5000);
    if (engine.calls().length >= count) {
      finish();
    }
  });
}

test("inspect gives found, absent and not known", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const host = openHostEngine(accessFor(engine, new TestClock(0)), HOST_FACTS);

    engine.setRules([{ match: ["volume", "inspect", "v"], answer: { stdout: '[{"Name":"v"}]' } }]);
    const foundResult = await host.inspect("volume", "v");
    expect(foundResult.kind).toBe("success");
    if (foundResult.kind === "success") {
      expect(foundResult.value.found).toBe(true);
    }

    engine.setRules([
      {
        match: ["volume", "inspect", "v"],
        answer: { stderr: 'Error: no such volume "v"', exitCode: 125 },
      },
    ]);
    const absentResult = await host.inspect("volume", "v");
    expect(absentResult.kind).toBe("success");
    if (absentResult.kind === "success") {
      expect(absentResult.value.found).toBe(false);
    }

    engine.setRules([{ match: ["volume", "inspect", "v"], answer: { stdout: "[{" } }]);
    const unknownResult = await host.inspect("volume", "v");
    expect(unknownResult.kind).toBe("unknown");
    if (unknownResult.kind === "unknown") {
      expect(unknownResult.cause).toBe("bad_answer");
    }
  } finally {
    engine.remove();
  }
});

test("a refused change is a failure and a silent engine is not known", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    const clock = new TestClock(0);
    const host = openHostEngine(accessFor(engine, clock), HOST_FACTS);

    engine.setRules([
      {
        match: ["volume", "create", "v"],
        answer: {
          stderr: "Error: volume with name v already exists: volume already exists",
          exitCode: 125,
        },
      },
    ]);
    const refused = await host.change(["volume", "create", "v"]);
    expect(refused.kind).toBe("failure");
    if (refused.kind === "failure") {
      expect(refused.reason).toBe("name_in_use");
    }

    engine.setRules([{ match: ["volume", "create", "hang"], answer: { hang: true } }]);
    const hang = host.change(["volume", "create", "hang"]);
    await waitForCalls(engine, 2);
    clock.advance(120000);
    const hangResult = await hang;
    expect(hangResult.kind).toBe("unknown");
    if (hangResult.kind === "unknown") {
      expect(hangResult.cause).toBe("timeout");
    }
  } finally {
    engine.remove();
  }
});

test("run gives the exit code of the program", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    engine.setRules([
      {
        match: ["exec", "c", "false"],
        answer: { exitCode: 3, stdout: "a", stderr: 'Error: no such volume "v"' },
      },
    ]);
    const host = openHostEngine(accessFor(engine, new TestClock(0)), HOST_FACTS);
    const result = await host.run(["exec", "c", "false"]);
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      expect(result.value).toEqual({
        exitCode: 3,
        stdout: "a",
        stderr: 'Error: no such volume "v"',
      });
    }
  } finally {
    engine.remove();
  }
});

test("the facts come from the host examination", () => {
  const baseEngine: EngineFacts = {
    kind: "podman",
    version: known("5.7.0", 0),
    rootless: known(true, 0),
    userNamespace: known(true, 0),
    seccomp: known(true, 0),
    apparmor: known(false, 0),
    selinux: known(false, 0),
    volumeLocation: known("/var/lib/containers", 0),
    remoteClient: known(false, 0),
  };
  const baseSystem: SystemFacts = {
    processor: known("x86_64", 0),
    processors: known(4, 0),
    memoryBytes: known(1024, 0),
    system: known("Test 1", 0),
    podmanAppArmorProfile: known(false, 0),
    maxUserNamespaces: known(1000, 0),
    tunDevice: known("open", 0),
    fuseDevice: known("open", 0),
    kernelSeccomp: known(true, 0),
    appArmorRestrictsUserNamespaces: known("no", 0),
    endsProcessesAtLogout: known(false, 0),
  };

  const withTrue = hostEngineFacts({ ...baseEngine, seccomp: known(true, 0) }, baseSystem);
  expect(withTrue.kind).toBe("success");
  if (withTrue.kind === "success") {
    expect(withTrue.value.seccomp).toBe("yes");
    expect(withTrue.value.appArmor).toBe("no");
  }

  const withFalse = hostEngineFacts({ ...baseEngine, seccomp: known(false, 0) }, baseSystem);
  expect(withFalse.kind).toBe("success");
  if (withFalse.kind === "success") {
    expect(withFalse.value.seccomp).toBe("no");
  }

  const withNotKnown = hostEngineFacts(
    { ...baseEngine, seccomp: notKnown("missing"), apparmor: notKnown("missing") },
    baseSystem,
  );
  expect(withNotKnown.kind).toBe("success");
  if (withNotKnown.kind === "success") {
    expect(withNotKnown.value.seccomp).toBe("not_known");
    expect(withNotKnown.value.appArmor).toBe("not_known");
  }

  const withoutProcessor = hostEngineFacts(baseEngine, {
    ...baseSystem,
    processor: notKnown("no answer"),
  });
  expect(withoutProcessor.kind).toBe("unknown");
});

test("the recording engine keeps the sequence and the input", async () => {
  const recording = makeRecordingEngine(() => success({ stdout: "", stderr: "" }));
  await recording.read(["ps"]);
  await recording.change(["create", "x"], "in");
  expect(recording.calls).toEqual([
    { method: "read", args: ["ps"] },
    { method: "change", args: ["create", "x"], stdin: "in" },
  ]);
});

test("TRN-27: the engine program gets the words of the stream", async () => {
  const engine = await makeFakeEngine("podman");
  let stream: ByteProcess | undefined;
  try {
    engine.setRules([{ match: ["exec", "-i", "m", "x"], answer: {} }]);
    const host = openHostEngine(
      {
        kind: "podman",
        program: engine.program,
        route: {
          kind: "shell",
          prefix: ["sh", "-c", 'exec 0</dev/null; eval "$0"'],
        },
        clock: new TestClock(0),
      },
      HOST_FACTS,
    );
    stream = host.openStream(["exec", "-i", "m", "x"]);
    await waitForCalls(engine, 1);
    expect(engine.calls().at(-1)?.argv).toEqual(["exec", "-i", "m", "x"]);
  } finally {
    stream?.kill();
    engine.remove();
  }
});
