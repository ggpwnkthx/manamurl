import { expect, test } from "bun:test";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { ENGINE_TEXTS } from "../../testing/fake-engine/texts";
import { TestClock } from "../../testing/test-clock";
import type { EnginePrograms } from "./select-engine";
import { engineCauses, enginePrograms, selectEngine } from "./select-engine";

function fakePrograms(podman: FakeEngine, docker: FakeEngine, clock: TestClock): EnginePrograms {
  const programs = enginePrograms({ kind: "local" }, clock);
  return {
    podman: { ...programs.podman, program: podman.program },
    docker: { ...programs.docker, program: docker.program },
  };
}

function podmanInfo(rootless: boolean): string {
  return JSON.stringify({
    version: { Version: "5.4.0" },
    host: {
      security: {
        rootless,
        seccompEnabled: true,
        apparmorEnabled: false,
        selinuxEnabled: false,
      },
      serviceIsRemote: false,
    },
    store: { volumePath: "/var/lib/containers/storage" },
  });
}

const DOCKER_INFO = JSON.stringify({
  ServerVersion: "28.0.1",
  SecurityOptions: ["name=seccomp,profile=builtin"],
  DockerRootDir: "/var/lib/docker",
});

function configurePodman(engine: FakeEngine, rootless: boolean): void {
  engine.setRules([{ match: ["info"], answer: { stdout: podmanInfo(rootless), exitCode: 0 } }]);
}

function configureDockerAnswering(engine: FakeEngine): void {
  engine.setRules([{ match: ["info"], answer: { stdout: DOCKER_INFO, exitCode: 0 } }]);
}

function configureDockerAbsent(engine: FakeEngine): void {
  engine.setRules([{ match: ["info"], answer: { stderr: ENGINE_TEXTS.noService, exitCode: 1 } }]);
}

function configurePodmanAbsent(engine: FakeEngine): void {
  engine.setRules([{ match: ["info"], answer: { stderr: "cannot connect", exitCode: 1 } }]);
}

test("HST-11: the first engine of the sequence that answers is selected", async () => {
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  try {
    const combinations: readonly {
      podmanAnswers: boolean;
      rootless: boolean;
      dockerAnswers: boolean;
      expected: "podman" | "docker" | undefined;
    }[] = [
      { podmanAnswers: false, rootless: false, dockerAnswers: false, expected: undefined },
      { podmanAnswers: false, rootless: false, dockerAnswers: true, expected: "docker" },
      { podmanAnswers: false, rootless: true, dockerAnswers: false, expected: undefined },
      { podmanAnswers: false, rootless: true, dockerAnswers: true, expected: "docker" },
      { podmanAnswers: true, rootless: false, dockerAnswers: false, expected: "podman" },
      { podmanAnswers: true, rootless: false, dockerAnswers: true, expected: "docker" },
      { podmanAnswers: true, rootless: true, dockerAnswers: false, expected: "podman" },
      { podmanAnswers: true, rootless: true, dockerAnswers: true, expected: "podman" },
    ];
    for (const combination of combinations) {
      if (combination.podmanAnswers) {
        configurePodman(podman, combination.rootless);
      } else {
        configurePodmanAbsent(podman);
      }
      if (combination.dockerAnswers) {
        configureDockerAnswering(docker);
      } else {
        configureDockerAbsent(docker);
      }
      const clock = new TestClock(100);
      const programs = fakePrograms(podman, docker, clock);
      const selection = await selectEngine(programs, undefined);
      if (combination.expected === undefined) {
        expect(selection.selected.found).toBe(false);
      } else {
        expect(selection.selected.found).toBe(true);
        if (selection.selected.found) {
          expect(selection.selected.item.kind).toBe(combination.expected);
        }
      }
    }
  } finally {
    podman.remove();
    docker.remove();
  }
});

test("HST-10: a selected engine is the only one that gets a command", async () => {
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  try {
    configurePodman(podman, true);
    configureDockerAnswering(docker);
    const clock = new TestClock(100);
    const programs = fakePrograms(podman, docker, clock);
    const selection = await selectEngine(programs, "docker");
    expect(selection.selected.found).toBe(true);
    if (selection.selected.found) {
      expect(selection.selected.item.kind).toBe("docker");
    }
    expect(docker.calls().length).toBeGreaterThan(0);
    expect(podman.calls()).toEqual([]);

    configureDockerAbsent(docker);
    const missing = await selectEngine(programs, "docker");
    expect(missing.selected.found).toBe(false);
    expect(podman.calls()).toEqual([]);
  } finally {
    podman.remove();
    docker.remove();
  }
});

test("HST-14: each engine has its own cause", async () => {
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  try {
    podman.setRules([{ match: ["info"], answer: { stderr: "xyz", exitCode: 1 } }]);
    docker.setRules([{ match: ["info"], answer: { stderr: ENGINE_TEXTS.noService, exitCode: 1 } }]);
    const clock = new TestClock(100);
    const programs = fakePrograms(podman, docker, clock);
    const selection = await selectEngine(programs, undefined);
    expect(selection.selected.found).toBe(false);
    const causes = engineCauses(selection.attempts);
    const podmanCause = causes.find((entry) => entry.engine === "Podman");
    const dockerCause = causes.find((entry) => entry.engine === "Docker");
    expect(podmanCause?.cause).toBe("Error text not known: xyz");
    expect(dockerCause?.cause.startsWith("No connection to the engine service: ")).toBe(true);
  } finally {
    podman.remove();
    docker.remove();
  }
});
