import type { HostFacts } from "./examination";

export type HostState = "connecting" | "online" | "offline";

export type HostStatus = {
  state: HostState;
  cause?: string;
  hint?: string;
  facts?: HostFacts;
};
