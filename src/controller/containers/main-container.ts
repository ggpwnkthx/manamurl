import { NESTED_ENGINE_ADDRESS } from "../../shared/nested-engine";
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
  nestedEngine?: boolean;
};

export const RUN_SIZE_MIB = 64; // ISO-15

// ISO-9
export const SUPERVISOR_COMMAND: readonly string[] = [
  "tini",
  "--",
  "/opt/manamurl/bin/manamurl",
  "supervisor",
];

export function mainContainerSpec(input: MainContainerInput): ContainerSpec {
  const names = workspaceNames(input.workspaceId);
  const nestedEngine = input.nestedEngine ?? false;
  const address = `tcp://${NESTED_ENGINE_ADDRESS}`;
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
    env: nestedEngine ? { ...input.env, DOCKER_HOST: address, CONTAINER_HOST: address } : input.env,
  };
}
