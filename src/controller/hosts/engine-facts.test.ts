import { expect, test } from "bun:test";
import { watch } from "node:fs";
import { dirname } from "node:path";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { TestClock } from "../../testing/test-clock";
import type { EngineAccess } from "../engine-results/engine";
import { type EngineFacts, readEngineFacts } from "./engine-facts";

function waitForCalls(engine: FakeEngine, count: number): Promise<void> {
  return new Promise((resolve, reject) => {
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
      resolve();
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

async function flushEvents(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

function engineAccess(kind: "podman" | "docker", program: string, clock: TestClock): EngineAccess {
  return { kind, program, route: { kind: "local" }, clock };
}

function requireFacts(result: Awaited<ReturnType<typeof readEngineFacts>>): EngineFacts {
  expect(result.kind).toBe("success");
  if (result.kind !== "success") {
    throw new Error(`the engine facts were ${result.kind}`);
  }
  return result.value;
}

test("HST-20: the read of an engine ends after 30 seconds", async () => {
  const engine = await makeFakeEngine("podman");
  try {
    engine.setRules([{ match: ["info"], answer: { hang: true } }]);
    const clock = new TestClock(0);
    let settled = false;
    const promise = readEngineFacts(engineAccess("podman", engine.program, clock)).then(
      (result) => {
        settled = true;
        return result;
      },
    );

    await waitForCalls(engine, 1);
    clock.advance(29999);
    await flushEvents();
    expect(settled).toBe(false);

    clock.advance(1);
    const result = await promise;
    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("timeout");
    }
  } finally {
    engine.remove();
  }
});

test("HST-16: Podman and Docker answers give the same facts", async () => {
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  try {
    const podmanAnswer = {
      version: { Version: "5.4.0" },
      host: {
        security: {
          rootless: true,
          seccompEnabled: true,
          apparmorEnabled: false,
          selinuxEnabled: false,
        },
        serviceIsRemote: false,
      },
      store: { volumePath: "/var/lib/containers/storage" },
    };
    const dockerAnswer = {
      ServerVersion: "28.0.1",
      SecurityOptions: ["name=seccomp,profile=builtin", "name=rootless"],
      DockerRootDir: "/var/lib/docker",
    };
    podman.setRules([
      { match: ["info"], answer: { stdout: JSON.stringify(podmanAnswer), exitCode: 0 } },
    ]);
    docker.setRules([
      { match: ["info"], answer: { stdout: JSON.stringify(dockerAnswer), exitCode: 0 } },
    ]);

    const podmanFacts = requireFacts(
      await readEngineFacts(engineAccess("podman", podman.program, new TestClock(100))),
    );
    const dockerFacts = requireFacts(
      await readEngineFacts(engineAccess("docker", docker.program, new TestClock(100))),
    );

    expect(podmanFacts.version).toEqual({ known: true, value: "5.4.0", at: 100 });
    expect(dockerFacts.version).toEqual({ known: true, value: "28.0.1", at: 100 });

    for (const facts of [podmanFacts, dockerFacts]) {
      expect(facts.rootless).toEqual({ known: true, value: true, at: 100 });
      expect(facts.seccomp).toEqual({ known: true, value: true, at: 100 });
      expect(facts.apparmor).toEqual({ known: true, value: false, at: 100 });
    }
    expect(podmanFacts.volumeLocation).toEqual({
      known: true,
      value: "/var/lib/containers/storage",
      at: 100,
    });
    expect(dockerFacts.volumeLocation).toEqual({
      known: true,
      value: "/var/lib/docker",
      at: 100,
    });
  } finally {
    podman.remove();
    docker.remove();
  }
});

test("HST-17: a field that is absent is not known", async () => {
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  try {
    const podmanAnswer = {
      version: { Version: "5.4.0" },
      host: {
        security: {
          rootless: true,
          apparmorEnabled: false,
          selinuxEnabled: false,
        },
      },
      store: { volumePath: "/var/lib/containers/storage" },
    };
    const dockerAnswer = {
      ServerVersion: "28.0.1",
      DockerRootDir: "/var/lib/docker",
    };
    podman.setRules([
      { match: ["info"], answer: { stdout: JSON.stringify(podmanAnswer), exitCode: 0 } },
    ]);
    docker.setRules([
      { match: ["info"], answer: { stdout: JSON.stringify(dockerAnswer), exitCode: 0 } },
    ]);

    const podmanFacts = requireFacts(
      await readEngineFacts(engineAccess("podman", podman.program, new TestClock(100))),
    );
    expect(podmanFacts.seccomp).toEqual({
      known: false,
      cause: "the engine did not give host.security.seccompEnabled",
    });

    const dockerFacts = requireFacts(
      await readEngineFacts(engineAccess("docker", docker.program, new TestClock(100))),
    );
    for (const field of [
      dockerFacts.rootless,
      dockerFacts.userNamespace,
      dockerFacts.seccomp,
      dockerFacts.apparmor,
      dockerFacts.selinux,
    ]) {
      expect(field).toEqual({
        known: false,
        cause: "the engine did not give SecurityOptions",
      });
    }
  } finally {
    podman.remove();
    docker.remove();
  }
});

test("ENG-5: a Docker program without its service gives no facts", async () => {
  const docker = await makeFakeEngine("docker");
  try {
    docker.setRules([
      {
        match: ["info"],
        answer: {
          stdout: JSON.stringify({
            ServerVersion: "28.0.1",
            ServerErrors: ["Cannot connect to the Docker daemon"],
          }),
          exitCode: 0,
        },
      },
    ]);

    const result = await readEngineFacts(
      engineAccess("docker", docker.program, new TestClock(100)),
    );
    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("no_engine_service");
    }
  } finally {
    docker.remove();
  }
});
