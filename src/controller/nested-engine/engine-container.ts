import type { ContainerSpec } from "../containers/container-spec";
import { workspaceLabels } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import { proxyVariables } from "../network-access/workspace-access";

export const MINIMUM_ENGINE_PROCESSES = 2048; // NST-12

export function engineContainerSpec(input: {
  workspaceId: string;
  projectId: string;
  image: string;
  processLimit: number;
  gateAddress: string | undefined;
}): ContainerSpec {
  const names = workspaceNames(input.workspaceId);
  return {
    name: names.engine,
    role: "engine",
    image: input.image,
    command: [],
    network: { kind: "container", name: names.main },
    volumes: [
      { name: names.codeVolume, at: "/workspace", readOnly: false },
      { name: names.engineVolume, at: "/storage", readOnly: false },
    ],
    tmpfs: [{ at: "/run" }, { at: "/tmp" }],
    limits: {
      processes: Math.max(MINIMUM_ENGINE_PROCESSES, input.processLimit),
    },
    labels: workspaceLabels({
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      role: "engine",
    }),
    env: proxyVariables(input.gateAddress),
  };
}
