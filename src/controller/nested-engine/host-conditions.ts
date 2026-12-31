import { assertNever } from "../../shared/bug";
import type { HostFacts } from "../hosts/examination";
import type { SystemFacts } from "../hosts/system-facts";

type ConditionName = "user_namespaces" | "apparmor" | "tun" | "fuse";

export type NestedEngineAnswer =
  | { value: "possible" }
  | {
      value: "not_possible";
      failed: { condition: ConditionName; repair: string }[];
    }
  | { value: "not_known"; cause: string };

type ConditionState = { kind: "good" } | { kind: "bad" } | { kind: "unknown"; cause: string };

type ConditionEntry = {
  condition: ConditionName;
  repair: string;
  state(system: SystemFacts): ConditionState;
};

function deviceState(device: SystemFacts["tunDevice"]): ConditionState {
  if (!device.known) {
    return { kind: "unknown", cause: device.cause };
  }
  return device.value === "open" ? { kind: "good" } : { kind: "bad" };
}

const CONDITION_TABLE: readonly ConditionEntry[] = [
  {
    condition: "user_namespaces",
    repair: "Set this kernel value to a higher number.",
    state: (system) => {
      if (!system.maxUserNamespaces.known) {
        return { kind: "unknown", cause: system.maxUserNamespaces.cause };
      }
      return system.maxUserNamespaces.value === 0 ? { kind: "bad" } : { kind: "good" };
    },
  },
  {
    condition: "apparmor",
    repair: "Install the profile of the distribution, or set the restriction to off.",
    state: (system) => {
      if (!system.appArmorRestrictsUserNamespaces.known) {
        return { kind: "unknown", cause: system.appArmorRestrictsUserNamespaces.cause };
      }
      if (system.appArmorRestrictsUserNamespaces.value !== "yes") {
        return { kind: "good" };
      }
      if (!system.podmanAppArmorProfile.known) {
        return { kind: "unknown", cause: system.podmanAppArmorProfile.cause };
      }
      return system.podmanAppArmorProfile.value ? { kind: "good" } : { kind: "bad" };
    },
  },
  {
    condition: "tun",
    repair: "Load the kernel module `tun`.",
    state: (system) => deviceState(system.tunDevice),
  },
  {
    condition: "fuse",
    repair: "Load the kernel module `fuse`.",
    state: (system) => deviceState(system.fuseDevice),
  },
];

export function decideNestedEngine(facts: HostFacts | undefined): NestedEngineAnswer {
  if (facts === undefined) {
    return { value: "not_known", cause: "The host was not examined." };
  }
  if (!facts.engine.remoteClient.known) {
    return { value: "not_known", cause: facts.engine.remoteClient.cause };
  }
  if (facts.engine.remoteClient.value) {
    return { value: "not_known", cause: "Only a deep examination can tell this." };
  }
  const failed: { condition: ConditionName; repair: string }[] = [];
  let unknownCause: string | undefined;
  for (const entry of CONDITION_TABLE) {
    const state = entry.state(facts.system);
    switch (state.kind) {
      case "bad":
        failed.push({ condition: entry.condition, repair: entry.repair });
        break;
      case "unknown":
        if (unknownCause === undefined) {
          unknownCause = `${entry.condition} is not known: ${state.cause}`;
        }
        break;
      case "good":
        break;
      default:
        return assertNever(state);
    }
  }
  if (failed.length > 0) {
    return { value: "not_possible", failed };
  }
  if (unknownCause !== undefined) {
    return { value: "not_known", cause: unknownCause };
  }
  return { value: "possible" };
}
