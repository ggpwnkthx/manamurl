import { expect, test } from "bun:test";
import { type ContainerRole, renderCreateArgs } from "./container-spec";

test("ISO-1 ISO-2 ISO-3 ISO-4 ISO-8: the arguments of a container have only the permitted settings", () => {
  const roles: ContainerRole[] = ["workspace", "egress", "helper"];
  for (const role of roles) {
    const result = renderCreateArgs({
      name: `test-${role}`,
      role,
      image: "localhost/manamurl-test:workspace",
      command: ["tini", "--", "sleep", "infinity"],
      network: { kind: "none" },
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
    });
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    const args = result.value;
    const positions = args
      .map((arg, index) => (arg === "--security-opt" ? index : -1))
      .filter((index) => index !== -1);
    expect(positions).toHaveLength(1);
    const position = positions[0];
    if (position === undefined) {
      throw new Error("missing --security-opt");
    }
    expect(args[position + 1]).toBe("no-new-privileges");
  }
});
