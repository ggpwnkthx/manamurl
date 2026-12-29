import { expect, test } from "bun:test";
import { ABSENT, success, unknown } from "../../shared/outcome";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { type ContainerRole, renderCreateArgs } from "./container-spec";
import { ensureVolume } from "./volumes";

test("ISO-1 ISO-2 ISO-3 ISO-4 ISO-8: the arguments of a container have only the permitted settings", () => {
  const roles: ContainerRole[] = ["workspace", "egress", "helper"];
  for (const role of roles) {
    const result = renderCreateArgs({
      name: `test-${role}`,
      role,
      image: "localhost/manamurl-test:workspace",
      command: ["tini", "--", "sleep", "infinity"],
      network: { kind: "none" },
      volumes: [],
    });
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    const args = result.value;
    const hasPair = (option: string, value: string): boolean =>
      args.some((arg, index) => arg === option && args[index + 1] === value);
    expect(hasPair("--user", "59000:59000")).toBe(true);
    expect(hasPair("--cap-drop", "ALL")).toBe(true);
    expect(args).toContain("--read-only");
    for (const forbidden of ["--privileged", "--cap-add", "--device"]) {
      expect(args).not.toContain(forbidden);
    }
  }
});

test("ISO-5: the main container and the gate get no-new-privileges", () => {
  const roles: ContainerRole[] = ["workspace", "egress", "helper"];
  for (const role of roles) {
    const result = renderCreateArgs({
      name: `test-${role}`,
      role,
      image: "localhost/manamurl-test:workspace",
      command: ["tini", "--", "sleep", "infinity"],
      network: { kind: "none" },
      volumes: [],
    });
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    const args = result.value;
    const values = args
      .map((arg, index) => (arg === "--security-opt" ? args[index + 1] : undefined))
      .filter((value): value is string => value !== undefined);
    expect(values.filter((value) => value === "no-new-privileges")).toHaveLength(1);
  }
});

test("ISO-10: a volume name with a slash is refused before the engine", async () => {
  for (const name of ["a/b", "/etc"]) {
    const result = renderCreateArgs({
      name: "test-workspace",
      role: "workspace",
      image: "localhost/manamurl-test:workspace",
      command: ["tini", "--", "sleep", "infinity"],
      network: { kind: "none" },
      volumes: [{ name, at: "/x", readOnly: false }],
    });
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("bad_volume");
    }
  }
  const engine = makeRecordingEngine(() => success({ stdout: "", stderr: "" }));
  const result = await ensureVolume(engine, "a/b", {});
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("bad_volume");
  }
  expect(engine.calls).toHaveLength(0);
});

test("ISO-11: a mount path with a colon is refused before the engine", () => {
  for (const at of ["/a:b", "/a/../b"]) {
    const result = renderCreateArgs({
      name: "test-workspace",
      role: "workspace",
      image: "localhost/manamurl-test:workspace",
      command: ["tini", "--", "sleep", "infinity"],
      network: { kind: "none" },
      volumes: [{ name: "v", at, readOnly: false }],
    });
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("bad_path");
    }
  }
});

test("ISO-10: a volume read without an answer makes no volume", async () => {
  const engine = makeRecordingEngine((call) => {
    if (call.method === "inspect") {
      return unknown("timeout", "no answer");
    }
    return success({ stdout: "", stderr: "" });
  });
  const result = await ensureVolume(engine, "v", {});
  expect(result.kind).toBe("unknown");
  expect(engine.calls).toHaveLength(1);
  expect(engine.calls[0]?.method).toBe("inspect");

  const absentEngine = makeRecordingEngine((call) => {
    if (call.method === "inspect") {
      return success(ABSENT);
    }
    return success({ stdout: "", stderr: "" });
  });
  const absent = await ensureVolume(absentEngine, "v", {});
  expect(absent.kind).toBe("success");
  expect(absentEngine.calls).toHaveLength(2);
  expect(absentEngine.calls[0]?.method).toBe("inspect");
  expect(absentEngine.calls[1]?.method).toBe("change");
  expect(absentEngine.calls[1]?.args).toEqual(["volume", "create", "v"]);
});
