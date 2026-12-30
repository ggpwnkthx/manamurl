import { workspaceLabels } from "../data-model/object-labels";
import { repositoryVolumeName, workspaceNames } from "../data-model/object-names";
import type { ContainerNetwork, ContainerSpec, ResourceLimits } from "./container-spec";

export type MainContainerInput = {
  workspaceId: string;
  projectId: string;
  image: string;
  limits: ResourceLimits;
  configLabel: Record<string, string>;
  network: ContainerNetwork;
  env: Record<string, string>;
};

export const RUN_SIZE_MIB = 64; // ISO-15

// ISO-9. M2-S5 replaces "sleep infinity" by the supervisor program.
export const SUPERVISOR_COMMAND: readonly string[] = ["tini", "--", "sleep", "infinity"];

export function mainContainerSpec(input: MainContainerInput): ContainerSpec {
  const names = workspaceNames(input.workspaceId);
  return {
    name: names.main,
    role: "workspace",
    image: input.image,
    command: [...SUPERVISOR_COMMAND],
    network: input.network,
    volumes: [
      { name: names.codeVolume, at: "/workspace", readOnly: false },
      { name: names.homeVolume, at: "/home/agent", readOnly: false },
      { name: repositoryVolumeName(input.projectId), at: "/manamurl/repo", readOnly: true },
      { name: names.ownerVolume, at: "/manamurl/owner", readOnly: true },
    ],
    tmpfs: [{ at: "/tmp" }, { at: "/var/tmp" }, { at: "/run", sizeMiB: RUN_SIZE_MIB }],
    limits: input.limits,
    labels: {
      ...workspaceLabels({
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        role: "workspace",
      }),
      ...input.configLabel,
    },
    env: input.env,
  };
}
