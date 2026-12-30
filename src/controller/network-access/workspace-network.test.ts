import { expect, test } from "bun:test";
import { systemIdSource } from "../../shared/id-source";
import { unknown } from "../../shared/outcome";
import { makeObjectModel } from "../../testing/object-model";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { SequenceIdSource } from "../../testing/test-clock";
import type { HostEngineFacts } from "../containers/host-engine";
import { networkLabels } from "../data-model/object-labels";
import { addressAt, createNetwork, networkCreateArgs, randomSubnet } from "./workspace-network";

function engineFacts(engine: "podman" | "docker", version: string): HostEngineFacts {
  return {
    engine,
    version,
    architecture: "x86_64",
    seccomp: "yes",
    appArmor: "no",
  };
}

test("EGR-1: a workspace network is a /28 bridge in 10.213.0.0/16", () => {
  expect(addressAt("10.213.7.16/28", 3)).toBe("10.213.7.19");

  for (let index = 0; index < 1000; index += 1) {
    const subnet = randomSubnet(systemIdSource);
    expect(subnet).toMatch(/^10\.213\.\d+\.\d+\/28$/);
    const last = Number(subnet.split("/")[0]?.split(".")[3]);
    expect(Number.isNaN(last)).toBe(false);
    expect(last % 16).toBe(0);
  }

  const args = networkCreateArgs(engineFacts("podman", "5.7.0"), {
    name: "manamurl-network-test",
    subnet: "10.213.7.16/28",
    internal: false,
    labels: { "manamurl.managed": "1" },
  });
  expect(args.kind).toBe("success");
  if (args.kind === "success") {
    const driverIndex = args.value.indexOf("--driver");
    expect(driverIndex).toBeGreaterThanOrEqual(0);
    expect(args.value[driverIndex + 1]).toBe("bridge");
    expect(args.value).toContain("--subnet");
    expect(args.value).toContain("10.213.7.16/28");
    expect(args.value).toContain("--label");
    expect(args.value).toContain("manamurl.managed=1");
    expect(args.value[args.value.length - 1]).toBe("manamurl-network-test");
  }
});

test("EGR-1: a subnet in use is not selected", async () => {
  const ids = new SequenceIdSource();
  const firstSubnet = randomSubnet(ids);
  const model = makeObjectModel();
  model.objects.push({
    kind: "network",
    name: "used-network",
    id: "network-used",
    labels: {},
    args: ["network", "create", "--driver", "bridge", "--subnet", firstSubnet, "used-network"],
  });
  const engine = makeRecordingEngine((call) => model.answer(call));

  const created = await createNetwork(engine, new SequenceIdSource(), {
    name: "manamurl-network-new",
    internal: true,
    labels: (subnet) => networkLabels({ workspaceId: "w", projectId: "p", subnet }),
  });
  expect(created.kind).toBe("success");
  if (created.kind === "success") {
    expect(created.value.name).toBe("manamurl-network-new");
    expect(created.value.subnet).not.toBe(firstSubnet);
    expect(created.value.subnet).toBe("10.213.0.0/28");
  }

  const faultedModel = makeObjectModel();
  const faulted = makeRecordingEngine((call) => faultedModel.answer(call));
  faultedModel.fault("network ls", unknown("timeout", "x"));
  const result = await createNetwork(faulted, new SequenceIdSource(), {
    name: "manamurl-network-faulted",
    internal: true,
    labels: (subnet) => networkLabels({ workspaceId: "w", projectId: "p", subnet }),
  });
  expect(result.kind).toBe("unknown");
  if (result.kind === "unknown") {
    expect(result.cause).toBe("timeout");
  }
  const createCalls = faulted.calls.filter(
    (call) => call.args[0] === "network" && call.args[1] === "create",
  );
  expect(createCalls).toHaveLength(0);
});

test("EGR-4 EGR-5: each engine gets its options for an internal network", () => {
  const input = (internal: boolean) => ({
    name: "manamurl-network-options",
    subnet: "10.213.7.16/28",
    internal,
    labels: { "manamurl.managed": "1" },
  });

  const podman = networkCreateArgs(engineFacts("podman", "5.7.0"), input(true));
  expect(podman.kind).toBe("success");
  if (podman.kind === "success") {
    expect(podman.value).toContain("--internal");
    expect(podman.value).toContain("--disable-dns");
    expect(podman.value).not.toContain("com.docker.network.bridge.gateway_mode_ipv4=isolated");
  }

  for (const version of ["27.1.0", "27.10.0", "28.0.0"]) {
    const docker = networkCreateArgs(engineFacts("docker", version), input(true));
    expect(docker.kind).toBe("success");
    if (docker.kind === "success") {
      expect(docker.value).toContain("--internal");
      expect(docker.value).toContain("com.docker.network.bridge.gateway_mode_ipv4=isolated");
      expect(docker.value).not.toContain("--disable-dns");
    }
  }

  const oldDocker = networkCreateArgs(engineFacts("docker", "27.0.3"), input(true));
  expect(oldDocker.kind).toBe("success");
  if (oldDocker.kind === "success") {
    expect(oldDocker.value).toContain("--internal");
    expect(oldDocker.value).not.toContain("--disable-dns");
    expect(oldDocker.value).not.toContain("com.docker.network.bridge.gateway_mode_ipv4=isolated");
  }

  const bad = networkCreateArgs(engineFacts("docker", ""), input(true));
  expect(bad.kind).toBe("failure");
  if (bad.kind === "failure") {
    expect(bad.reason).toBe("bad_version");
    expect(bad.message).toBe("the Docker version is not readable");
  }

  for (const facts of [engineFacts("podman", "5.7.0"), engineFacts("docker", "28.0.0")]) {
    const open = networkCreateArgs(facts, input(false));
    expect(open.kind).toBe("success");
    if (open.kind === "success") {
      expect(open.value).not.toContain("--internal");
      expect(open.value).not.toContain("--disable-dns");
      expect(open.value).not.toContain("com.docker.network.bridge.gateway_mode_ipv4=isolated");
    }
  }
});
