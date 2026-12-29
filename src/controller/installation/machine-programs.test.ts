import { expect, test } from "bun:test";
import { makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { ENGINE_TEXTS } from "../../testing/fake-engine/texts";
import { TestClock } from "../../testing/test-clock";
import type { EngineAccess } from "../engine-results/engine";
import type { EnginePrograms } from "../hosts/select-engine";
import { examineEngines, examineTools, firstStartText } from "./machine-programs";

function access(kind: "podman" | "docker", program: string, clock: TestClock): EngineAccess {
  return {
    kind,
    program,
    route: { kind: "local" },
    clock,
  };
}

function programs(podman: EngineAccess, docker: EngineAccess): EnginePrograms {
  return { podman, docker };
}

test("INS-11: each engine program is found, absent or not known", async () => {
  const podman = await makeFakeEngine("podman");
  const docker = await makeFakeEngine("docker");
  try {
    podman.setRules([
      {
        match: ["info", "--format", "json"],
        answer: {
          stdout: JSON.stringify({
            version: { Version: "4.9.3" },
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
          }),
          exitCode: 0,
        },
      },
    ]);
    docker.setRules([
      {
        match: ["info", "--format", "json"],
        answer: { stderr: ENGINE_TEXTS.noService, exitCode: 1 },
      },
    ]);
    const clock = new TestClock(1000);
    const foundAndAbsent = await examineEngines(
      programs(
        access("podman", podman.program, clock),
        access("docker", "/nonexistent/manamurl-test-docker", clock),
      ),
    );
    expect(foundAndAbsent).toEqual([
      { program: "podman", result: "found", detail: "4.9.3" },
      { program: "docker", result: "absent", detail: "No engine program" },
    ]);

    const withoutService = await examineEngines(
      programs(
        access("podman", "/nonexistent/manamurl-test-podman", clock),
        access("docker", docker.program, clock),
      ),
    );
    expect(withoutService).toEqual([
      { program: "podman", result: "absent", detail: "No engine program" },
      {
        program: "docker",
        result: "not known",
        detail: "No connection to the engine service",
      },
    ]);
  } finally {
    podman.remove();
    docker.remove();
  }
});

test("INS-11: without an engine the text has the next step", () => {
  const lines = firstStartText([
    { program: "podman", result: "absent", detail: "No engine program" },
    {
      program: "docker",
      result: "not known",
      detail: "No connection to the engine service",
    },
  ]);
  expect(lines).toEqual([
    "podman: absent (No engine program)",
    "docker: not known (No connection to the engine service)",
    'Next step: add a remote host with "manamurl host add <user@host>", or install Podman 4.9 or newer.',
  ]);

  const withFound = firstStartText([
    { program: "podman", result: "found", detail: "4.9.3" },
    { program: "docker", result: "absent", detail: "No engine program" },
  ]);
  expect(withFound).toHaveLength(2);
  expect(withFound).not.toContain(
    'Next step: add a remote host with "manamurl host add <user@host>", or install Podman 4.9 or newer.',
  );
});

test("INS-13: an absent program is named with its use", () => {
  expect(examineTools((program) => program !== "git")).toEqual([
    { program: "git", neededFor: "to add projects and to publish work" },
  ]);
  expect(examineTools((program) => program !== "ssh")).toEqual([
    { program: "ssh", neededFor: "to use a remote host" },
  ]);
});
