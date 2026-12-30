import { expect, test } from "bun:test";
import { systemIdSource } from "../../shared/id-source";
import { unknown } from "../../shared/outcome";
import { makeObjectModel } from "../../testing/object-model";
import { makeRecordingEngine } from "../../testing/recording-engine";
import type { HostEngineFacts } from "../containers/host-engine";
import { networkLabels, workspaceLabels } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import { checkNetwork } from "./network-reuse";
import { ensureWorkspaceAccess } from "./workspace-access";

const ID = "aaaaaaaaaa";
const PROJECT = "bbbbbbbbbb";
const SUBNET = "10.213.7.16/28";
const NAME = workspaceNames(ID).network;

const PODMAN_FACTS: HostEngineFacts = {
  engine: "podman",
  version: "5.7.0",
  architecture: "x86_64",
  seccomp: "yes",
  appArmor: "no",
};

const DOCKER_FACTS: HostEngineFacts = {
  engine: "docker",
  version: "28.0.0",
  architecture: "x86_64",
  seccomp: "yes",
  appArmor: "no",
};

function labels(): Record<string, string> {
  return networkLabels({ workspaceId: ID, projectId: PROJECT, subnet: SUBNET });
}

function podmanReport(changes: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    driver: "bridge",
    subnets: [{ subnet: SUBNET }],
    internal: true,
    dns_enabled: false,
    labels: labels(),
    ...changes,
  };
}

function dockerReport(changes: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    Driver: "bridge",
    IPAM: { Config: [{ Subnet: SUBNET }] },
    Internal: true,
    Options: { "com.docker.network.bridge.gateway_mode_ipv4": "isolated" },
    Labels: labels(),
    ...changes,
  };
}

test("EGR-41: a network with all properties is used again", async () => {
  const internalExpected = {
    name: NAME,
    labels: workspaceLabels({ workspaceId: ID, projectId: PROJECT }),
    internal: true,
  };
  const openExpected = {
    name: NAME,
    labels: workspaceLabels({ workspaceId: ID, projectId: PROJECT }),
    internal: false,
  };
  const outExpected = {
    name: "manamurl-out",
    labels: { "manamurl.managed": "1", "manamurl.role": "egress" },
    internal: false,
  };
  const cases: {
    facts: HostEngineFacts;
    report: Record<string, unknown>;
    expected: { name: string; labels: Record<string, string>; internal: boolean };
  }[] = [
    { facts: PODMAN_FACTS, report: podmanReport(), expected: internalExpected },
    { facts: DOCKER_FACTS, report: dockerReport(), expected: internalExpected },
    {
      facts: PODMAN_FACTS,
      report: podmanReport({ internal: false, dns_enabled: true }),
      expected: openExpected,
    },
    {
      facts: DOCKER_FACTS,
      report: dockerReport({
        Internal: false,
        Options: {},
      }),
      expected: openExpected,
    },
    {
      facts: PODMAN_FACTS,
      report: podmanReport({
        internal: false,
        dns_enabled: true,
        labels: { ...labels(), "manamurl.role": "egress" },
      }),
      expected: outExpected,
    },
    {
      facts: DOCKER_FACTS,
      report: dockerReport({
        Internal: false,
        Options: {},
        Labels: { ...labels(), "manamurl.role": "egress" },
      }),
      expected: outExpected,
    },
  ];
  for (const entry of cases) {
    const result = checkNetwork(entry.facts, entry.report, entry.expected);
    expect(result).toEqual({ kind: "success", value: { subnet: SUBNET } });
  }

  const model = makeObjectModel();
  const engine = makeRecordingEngine(model.answer);
  const input = {
    workspaceId: ID,
    projectId: PROJECT,
    helperImage: "manamurl-helper",
    network: { mode: "public" as const, rules: { mode: "public" as const } },
  };
  const first = await ensureWorkspaceAccess(engine, systemIdSource, input);
  expect(first.kind).toBe("success");
  if (first.kind !== "success") {
    return;
  }
  const callsBefore = engine.calls.length;
  const second = await ensureWorkspaceAccess(engine, systemIdSource, input);
  expect(second.kind).toBe("success");
  if (second.kind !== "success") {
    return;
  }
  expect(second.value.subnet).toBe(first.value.subnet);
  const creates = engine.calls
    .slice(callsBefore)
    .filter(
      (call) => call.method === "change" && call.args[0] === "network" && call.args[1] === "create",
    );
  expect(creates).toHaveLength(0);
});

test("EGR-42: each different or absent property refuses the reuse", async () => {
  const expected = {
    name: NAME,
    labels: workspaceLabels({ workspaceId: ID, projectId: PROJECT }),
    internal: true,
  };
  const cases: {
    facts: HostEngineFacts;
    report: Record<string, unknown>;
    message: string;
  }[] = [];

  const podmanWithout = (field: string): Record<string, unknown> => {
    const report = podmanReport();
    delete report[field];
    return report;
  };
  cases.push({
    facts: PODMAN_FACTS,
    report: podmanReport({ driver: "vlan" }),
    message: `${NAME}: the property driver is vlan and not bridge`,
  });
  cases.push({
    facts: PODMAN_FACTS,
    report: podmanWithout("driver"),
    message: `${NAME}: the property driver is absent and not bridge`,
  });
  cases.push({
    facts: PODMAN_FACTS,
    report: podmanReport({ subnets: [{ subnet: "10.213.7.32/28" }] }),
    message: `${NAME}: the property subnet is 10.213.7.32/28 and not ${SUBNET}`,
  });
  cases.push({
    facts: PODMAN_FACTS,
    report: podmanWithout("subnets"),
    message: `${NAME}: the property subnet is absent and not ${SUBNET}`,
  });
  cases.push({
    facts: PODMAN_FACTS,
    report: podmanReport({ subnets: [{ subnet: SUBNET }, {}] }),
    message: `${NAME}: the property subnet is absent and not ${SUBNET}`,
  });
  cases.push({
    facts: PODMAN_FACTS,
    report: podmanReport({
      labels: { ...labels(), "manamurl.workspace": "otherws123" },
    }),
    message: `${NAME}: the property label manamurl.workspace is otherws123 and not ${ID}`,
  });
  {
    const withoutLabel = labels();
    delete withoutLabel["manamurl.workspace"];
    cases.push({
      facts: PODMAN_FACTS,
      report: podmanReport({ labels: withoutLabel }),
      message: `${NAME}: the property label manamurl.workspace is absent and not ${ID}`,
    });
  }
  cases.push({
    facts: PODMAN_FACTS,
    report: podmanReport({ internal: false, dns_enabled: true }),
    message: `${NAME}: the property internal is false and not true`,
  });
  cases.push({
    facts: PODMAN_FACTS,
    report: podmanWithout("internal"),
    message: `${NAME}: the property internal is absent and not true`,
  });
  cases.push({
    facts: PODMAN_FACTS,
    report: podmanReport({ dns_enabled: true }),
    message: `${NAME}: the property dns is true and not false`,
  });
  cases.push({
    facts: PODMAN_FACTS,
    report: podmanWithout("dns_enabled"),
    message: `${NAME}: the property dns is absent and not false`,
  });
  cases.push({
    facts: DOCKER_FACTS,
    report: dockerReport({
      Options: { "com.docker.network.bridge.gateway_mode_ipv4": "host" },
    }),
    message: `${NAME}: the property gateway mode is host and not isolated`,
  });
  cases.push({
    facts: DOCKER_FACTS,
    report: dockerReport({ Options: {} }),
    message: `${NAME}: the property gateway mode is absent and not isolated`,
  });
  cases.push({
    facts: { ...DOCKER_FACTS, version: "" },
    report: dockerReport({ Options: {} }),
    message: `${NAME}: the property gateway mode is absent and not isolated`,
  });
  cases.push({
    facts: { ...DOCKER_FACTS, version: "x.y" },
    report: dockerReport({ Options: {} }),
    message: `${NAME}: the property gateway mode is absent and not isolated`,
  });

  for (const entry of cases) {
    const result = checkNetwork(entry.facts, entry.report, expected);
    expect(result).toEqual({
      kind: "failure",
      reason: "property_differs",
      message: entry.message,
    });
  }

  const model = makeObjectModel();
  model.fault("inspect network", unknown("timeout", "x"));
  const engine = makeRecordingEngine(model.answer);
  const result = await ensureWorkspaceAccess(engine, systemIdSource, {
    workspaceId: ID,
    projectId: PROJECT,
    helperImage: "manamurl-helper",
    network: { mode: "public", rules: { mode: "public" } },
  });
  expect(result.kind).toBe("unknown");
});
