import { z } from "zod";
import { failure, type Outcome, success } from "../../shared/outcome";
import type { HostEngineFacts } from "../containers/host-engine";

const podmanNetworkSchema = z.object({
  driver: z.string().optional(),
  subnets: z.array(z.object({ subnet: z.string().optional() })).optional(),
  internal: z.boolean().optional(),
  dns_enabled: z.boolean().optional(),
  labels: z.record(z.string(), z.string()).optional(),
});

const dockerNetworkSchema = z.object({
  Driver: z.string().optional(),
  IPAM: z
    .object({
      Config: z.array(z.object({ Subnet: z.string().optional() })).optional(),
    })
    .optional(),
  Internal: z.boolean().optional(),
  Options: z.record(z.string(), z.string()).optional(),
  Labels: z.record(z.string(), z.string()).optional(),
});

type NetworkFacts = {
  driver?: string;
  subnets?: string[];
  subnetEntryCount?: number;
  internal?: boolean;
  dnsEnabled?: boolean;
  gatewayMode?: string;
  labels?: Record<string, string>;
};

function readNetworkFacts(facts: HostEngineFacts, report: unknown): NetworkFacts {
  if (facts.engine === "podman") {
    const parsed = podmanNetworkSchema.safeParse(report);
    if (!parsed.success) {
      return {};
    }
    const subnets = parsed.data.subnets
      ?.map((entry) => entry.subnet)
      .filter((entry): entry is string => entry !== undefined);
    const result: NetworkFacts = {};
    if (parsed.data.driver !== undefined) result.driver = parsed.data.driver;
    if (subnets !== undefined) result.subnets = subnets;
    if (parsed.data.subnets !== undefined) {
      result.subnetEntryCount = parsed.data.subnets.length;
    }
    if (parsed.data.internal !== undefined) result.internal = parsed.data.internal;
    if (parsed.data.dns_enabled !== undefined) result.dnsEnabled = parsed.data.dns_enabled;
    if (parsed.data.labels !== undefined) result.labels = parsed.data.labels;
    return result;
  }
  const parsed = dockerNetworkSchema.safeParse(report);
  if (!parsed.success) {
    return {};
  }
  const subnetEntries = parsed.data.IPAM?.Config;
  const subnets = subnetEntries
    ?.map((entry) => entry.Subnet)
    .filter((entry): entry is string => entry !== undefined);
  const options = parsed.data.Options;
  const result: NetworkFacts = {};
  if (parsed.data.Driver !== undefined) result.driver = parsed.data.Driver;
  if (subnets !== undefined) result.subnets = subnets;
  if (subnetEntries !== undefined) result.subnetEntryCount = subnetEntries.length;
  if (parsed.data.Internal !== undefined) result.internal = parsed.data.Internal;
  if (options !== undefined) {
    const gatewayMode = options["com.docker.network.bridge.gateway_mode_ipv4"];
    if (gatewayMode !== undefined) {
      result.gatewayMode = gatewayMode;
    }
  }
  if (parsed.data.Labels !== undefined) result.labels = parsed.data.Labels;
  return result;
}

function dockerVersion(version: string): { major: number; minor: number } | undefined {
  const parts = version.split(".");
  const majorText = parts[0];
  const minorText = parts[1];
  if (majorText === undefined || minorText === undefined) {
    return undefined;
  }
  if (!/^\d+$/.test(majorText) || !/^\d+$/.test(minorText)) {
    return undefined;
  }
  return { major: Number(majorText), minor: Number(minorText) };
}

function isWorkspaceSubnet(text: string): boolean {
  const match = /^10\.213\.(\d{1,3})\.(\d{1,3})\/28$/.exec(text);
  if (match === null) {
    return false;
  }
  const third = Number(match[1]);
  const fourth = Number(match[2]);
  return third <= 255 && fourth <= 255 && fourth % 16 === 0;
}

function foundText(value: string | boolean | undefined): string {
  return value === undefined ? "absent" : String(value);
}

function differs(
  name: string,
  property: string,
  found: string | boolean | undefined,
  expected: string,
): Outcome<never, "property_differs"> {
  return failure(
    "property_differs",
    `${name}: the property ${property} is ${foundText(found)} and not ${expected}`,
  );
}

export function checkNetwork(
  facts: HostEngineFacts,
  report: unknown,
  expected: { name: string; labels: Record<string, string>; internal: boolean },
): Outcome<{ subnet: string }, "property_differs"> {
  const actual = readNetworkFacts(facts, report);

  if (actual.driver !== "bridge") {
    return differs(expected.name, "driver", actual.driver, "bridge");
  }

  const subnet =
    actual.subnetEntryCount === 1 && actual.subnets !== undefined && actual.subnets.length === 1
      ? actual.subnets[0]
      : undefined;
  const subnetLabel = actual.labels?.["manamurl.subnet"];
  if (
    subnet === undefined ||
    !isWorkspaceSubnet(subnet) ||
    subnetLabel === undefined ||
    subnet !== subnetLabel
  ) {
    return failure(
      "property_differs",
      `${expected.name}: the property subnet is ${
        subnet === undefined ? "absent" : subnet
      } and not ${subnetLabel ?? "the subnet label"}`,
    );
  }

  for (const [key, value] of Object.entries(expected.labels)) {
    const label = actual.labels?.[key];
    if (label !== value) {
      return differs(expected.name, `label ${key}`, label, value);
    }
  }

  if (actual.internal !== expected.internal) {
    return differs(expected.name, "internal", actual.internal, String(expected.internal));
  }

  if (expected.internal) {
    if (facts.engine === "podman") {
      if (actual.dnsEnabled !== false) {
        return differs(expected.name, "dns", actual.dnsEnabled, "false");
      }
    } else if (facts.engine === "docker") {
      const version = dockerVersion(facts.version);
      if (version === undefined) {
        return differs(expected.name, "gateway mode", actual.gatewayMode, "isolated");
      }
      if (version.major > 27 || (version.major === 27 && version.minor >= 1)) {
        if (actual.gatewayMode !== "isolated") {
          return differs(expected.name, "gateway mode", actual.gatewayMode, "isolated");
        }
      }
    }
  }

  return success({ subnet });
}
