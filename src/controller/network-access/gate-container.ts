import { assertNever } from "../../shared/bug";
import type { GateRules } from "../../shared/gate-rules";
import type { IdSource } from "../../shared/id-source";
import { type Outcome, success } from "../../shared/outcome";
import type { ContainerSpec } from "../containers/container-spec";
import { type CreateReason, createContainer, startContainer } from "../containers/create-container";
import type { HostEngine } from "../containers/host-engine";
import { OUT_NETWORK } from "../data-model/object-names";
import { checkNetwork } from "./network-reuse";
import { addressAt, createNetwork, type NetworkReason } from "./workspace-network";

// EGR-6
export const GATE_OFFSET = 2;
// EGR-6
export const MAIN_OFFSET = 3;
// EGR-49
export const NEW_GATE_OFFSET = 4;

export type GateReason = CreateReason | NetworkReason | "property_differs";

export type GateInput = {
  name: string;
  network: string;
  subnet: string;
  offset: number;
  image: string;
  rules: GateRules;
  labels: Record<string, string>;
};

export async function ensureOutNetwork(
  engine: HostEngine,
  ids: IdSource,
): Promise<Outcome<true, GateReason>> {
  const checkedOut = (item: unknown): Outcome<true, GateReason> => {
    const checked = checkNetwork(engine.facts, item, {
      name: OUT_NETWORK,
      labels: { "manamurl.managed": "1", "manamurl.role": "egress" },
      internal: false,
    });
    switch (checked.kind) {
      case "success":
        return success(true);
      case "failure":
      case "unknown":
        return checked;
      default:
        return assertNever(checked);
    }
  };
  const inspected = await engine.inspect("network", OUT_NETWORK);
  switch (inspected.kind) {
    case "failure":
      return inspected;
    case "unknown":
      return inspected;
    case "success": {
      if (inspected.value.found) {
        return checkedOut(inspected.value.item);
      }
      const created = await createNetwork(engine, ids, {
        name: OUT_NETWORK,
        internal: false,
        labels: (subnet) => ({
          "manamurl.managed": "1",
          "manamurl.role": "egress",
          "manamurl.subnet": subnet,
        }),
      });
      switch (created.kind) {
        case "success":
          return success(true);
        case "unknown":
          return created;
        case "failure": {
          if (created.reason !== "name_in_use") {
            return created;
          }
          const again = await engine.inspect("network", OUT_NETWORK);
          switch (again.kind) {
            case "failure":
              return again;
            case "unknown":
              return again;
            case "success":
              return again.value.found ? checkedOut(again.value.item) : created;
            default:
              return assertNever(again);
          }
        }
        default:
          return assertNever(created);
      }
    }
    default:
      return assertNever(inspected);
  }
}

export async function createGate(
  engine: HostEngine,
  input: GateInput,
): Promise<Outcome<true, GateReason>> {
  const spec: ContainerSpec = {
    name: input.name,
    role: "egress",
    image: input.image,
    command: ["tini", "--", "/opt/manamurl/bin/manamurl", "gate"],
    network: {
      kind: "network",
      name: input.network,
      address: addressAt(input.subnet, input.offset),
    },
    volumes: [],
    tmpfs: [{ at: "/tmp" }],
    limits: { processes: 128, memoryMiB: 256 },
    labels: input.labels,
    env: {
      MANAMURL_GATE_SUBNET: input.subnet,
      MANAMURL_GATE_RULES: JSON.stringify(input.rules),
    },
  };
  const created = await createContainer(engine, spec);
  switch (created.kind) {
    case "failure":
    case "unknown":
      return created;
    case "success":
      break;
    default:
      return assertNever(created);
  }
  const connected = await engine.change(["network", "connect", OUT_NETWORK, input.name]);
  switch (connected.kind) {
    case "failure":
    case "unknown":
      return connected;
    case "success":
      break;
    default:
      return assertNever(connected);
  }
  const started = await startContainer(engine, input.name);
  switch (started.kind) {
    case "failure":
    case "unknown":
      return started;
    case "success":
      return success(true);
    default:
      return assertNever(started);
  }
}
