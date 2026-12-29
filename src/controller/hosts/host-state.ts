import type { Known } from "../../shared/known";
import type { ContainerData } from "../engine-results/container-list";
import type { HostFacts } from "./examination";
import type { HostLoad } from "./load";

export type HostState = "connecting" | "online" | "offline";

export type HostStatus = {
  state: HostState;
  cause?: string;
  hint?: string;
  facts?: HostFacts;
  containers: Known<ContainerData[]>;
  lastGoodCheck?: number;
  load?: HostLoad;
};
