import type { ContainerSpec } from "./container-spec";

export type MainContainerInput = {
  name: string;
  image: string;
  codeVolume: string;
  homeVolume: string;
};

// ISO-9. M2-S5 replaces "sleep infinity" by the supervisor program.
export const SUPERVISOR_COMMAND: readonly string[] = ["tini", "--", "sleep", "infinity"];

export function mainContainerSpec(input: MainContainerInput): ContainerSpec {
  return {
    name: input.name,
    role: "workspace",
    image: input.image,
    command: [...SUPERVISOR_COMMAND],
    network: { kind: "none" },
    volumes: [
      { name: input.codeVolume, at: "/workspace", readOnly: false },
      { name: input.homeVolume, at: "/home/agent", readOnly: false },
    ],
  };
}
