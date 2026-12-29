import { expect, test } from "bun:test";
import type { Outcome } from "../../shared/outcome";
import type { HostRecord } from "../../shared/records/hosts";
import { checkHostChange, checkNewHost, type HostRefusal, type NewHost } from "./host-values";

function givenHost(overrides: Partial<HostRecord> = {}): HostRecord {
  return {
    id: "0123456789",
    name: "other",
    logins: false,
    maxWorkspaces: 20,
    ...overrides,
  };
}

function refusalOf(outcome: Outcome<unknown, HostRefusal>): HostRefusal {
  expect(outcome.kind).toBe("failure");
  if (outcome.kind !== "failure") {
    throw new Error("expected a failure");
  }
  return outcome.reason;
}

function messageOf(outcome: Outcome<unknown, HostRefusal>): string {
  expect(outcome.kind).toBe("failure");
  if (outcome.kind !== "failure") {
    throw new Error("expected a failure");
  }
  return outcome.message;
}

function addHost(input: NewHost, others: HostRecord[] = []) {
  return checkNewHost(input, others, () => true);
}

test("HST-2 HST-3: a bad port and an absent key file are refused", () => {
  for (const port of [0, 65536, 1.5]) {
    const outcome = checkNewHost({ target: "a@build.example", port }, [], () => true);
    expect(refusalOf(outcome)).toBe("port_not_valid");
    expect(messageOf(outcome)).toContain(`the port ${port}`);
  }
  const absentKey = checkNewHost(
    { target: "a@build.example", identityFile: "/missing/key" },
    [],
    () => false,
  );
  expect(refusalOf(absentKey)).toBe("identity_file_not_readable");
  expect(messageOf(absentKey)).toContain("/missing/key");
  for (const target of ["", "-a@build.example"]) {
    const outcome = checkNewHost({ target }, [], () => true);
    expect(refusalOf(outcome)).toBe("target_not_valid");
    const message = messageOf(outcome);
    expect(message).toContain(`the target "${target}"`);
    expect(message).toContain("nonempty");
    expect(message).toContain("hyphen");
  }
});

test("HST-4: the name comes from the target", () => {
  const first = addHost({ target: "a@build.example" });
  expect(first.kind).toBe("success");
  if (first.kind === "success") {
    expect(first.value.name).toBe("build");
  }

  const second = addHost({ target: "a@build.example" }, [givenHost({ name: "build" })]);
  expect(second.kind).toBe("success");
  if (second.kind === "success") {
    expect(second.value.name).toBe("build-2");
  }
});

test("HST-5: a name in use is refused", () => {
  const outcome = checkNewHost(
    { target: "a@other.example", name: "build" },
    [givenHost({ name: "Build" })],
    () => true,
  );
  expect(refusalOf(outcome)).toBe("name_in_use");
  expect(messageOf(outcome)).toContain('"Build"');

  const reverse = checkNewHost(
    { target: "a@other.example", name: "Build" },
    [givenHost({ name: "build" })],
    () => true,
  );
  expect(refusalOf(reverse)).toBe("name_in_use");
});

test("HST-6: the same target and port are refused", () => {
  const existing = givenHost({ name: "first", ssh: { target: "a@b" } });

  const withoutPort = addHost({ target: "a@b", name: "second" }, [existing]);
  expect(refusalOf(withoutPort)).toBe("target_in_use");
  expect(messageOf(withoutPort)).toContain('"first"');

  const withPort22 = addHost({ target: "a@b", port: 22, name: "second" }, [existing]);
  expect(refusalOf(withPort22)).toBe("target_in_use");

  const samePort = addHost({ target: "a@b", port: 2222, name: "second" }, [
    givenHost({ name: "first", ssh: { target: "a@b", port: 2222 } }),
  ]);
  expect(refusalOf(samePort)).toBe("target_in_use");

  const otherPort = addHost({ target: "a@b", port: 2222, name: "second" }, [existing]);
  expect(otherPort.kind).toBe("success");
});

test("HST-15: the engine of a host with a workspace stays", () => {
  const host = givenHost({
    name: "build",
    ssh: { target: "a@build.example" },
    engine: "podman",
    mark: "0123456789abcdef0123456789abcdef",
  });

  const refused = checkHostChange(host, { engine: "docker" }, [], 1);
  expect(refusalOf(refused)).toBe("host_in_use");

  const changed = checkHostChange(host, { engine: "docker" }, [], 0);
  expect(changed.kind).toBe("success");
  if (changed.kind === "success") {
    expect(changed.value.engine).toBe("docker");
    expect(changed.value.mark).toBeUndefined();
    expect("mark" in changed.value).toBe(false);
  }
});
