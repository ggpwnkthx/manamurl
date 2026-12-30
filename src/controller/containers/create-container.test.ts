import { expect, test } from "bun:test";
import { ABSENT, found, success, unknown } from "../../shared/outcome";
import { makeRecordingEngine } from "../../testing/recording-engine";
import type { ContainerRole, ContainerSpec } from "./container-spec";
import { createContainer } from "./create-container";
import { profileFor } from "./seccomp-profile";

function specFor(role: ContainerRole): ContainerSpec {
  return {
    name: `manamurl-test-${role}`,
    role,
    image: "manamurl-test-image",
    command: ["sleep", "infinity"],
    network: { kind: "none" },
    volumes: [],
    tmpfs: [],
    limits: { processes: 1 },
    labels: {},
    env: {},
  };
}

test("ISO-6: the profile goes to the engine through standard input", async () => {
  for (const role of ["workspace", "egress"] as const) {
    const engine = makeRecordingEngine(() => success({ stdout: "", stderr: "" }));
    const result = await createContainer(engine, specFor(role));
    expect(result.kind).toBe("success");
    const first = engine.calls[0];
    if (first === undefined) {
      throw new Error("createContainer made no call");
    }
    expect(first.method).toBe("change");
    expect(first.args).toContain("seccomp=/dev/stdin");
    const profile = profileFor(role, "x86_64");
    if (profile.kind !== "success") {
      throw new Error(profile.message);
    }
    expect(first.stdin).toBe(JSON.stringify(profile.value));
  }
});

test("ISO-6: a lost answer to create leads to a read and no second create", async () => {
  const cases = [
    { answer: success(found({})), kind: "success" as const },
    { answer: success(ABSENT), kind: "failure" as const },
    { answer: unknown("timeout", "y"), kind: "unknown" as const },
  ];
  for (const entry of cases) {
    const spec = specFor("workspace");
    const engine = makeRecordingEngine((call) => {
      if (call.method === "change") {
        return unknown("timeout", "x");
      }
      if (call.method === "inspect") {
        return entry.answer;
      }
      throw new Error(`unexpected call ${call.method}`);
    });
    const result = await createContainer(engine, spec);
    expect(result.kind).toBe(entry.kind);
    if (entry.kind === "failure" && result.kind === "failure") {
      expect(result.reason).toBe("refused");
    }
    expect(engine.calls.length).toBe(2);
    expect(engine.calls[0]?.method).toBe("change");
    expect(engine.calls[1]?.method).toBe("inspect");
    if (engine.calls[1] !== undefined) {
      expect(engine.calls[1].args).toEqual(["container", spec.name]);
    }
    const creates = engine.calls.filter(
      (call) => call.method === "change" && call.args[0] === "create",
    );
    expect(creates.length).toBe(1);
  }
});
