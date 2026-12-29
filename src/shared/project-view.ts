import { ABSENT, type Found, found } from "./outcome";

export function directoryLines(branches: readonly string[]): string[] {
  return [
    ...branches,
    "Each agent of this project can read all these branches, also those that you never published.",
  ];
}

export type NetworkOffer = {
  mode: "public" | "allowlist";
  text: string;
  destinations: string[];
  selected: boolean;
};

export function networkOffer(allowlist: readonly string[]): NetworkOffer[] {
  return [
    {
      mode: "public",
      text: "Agents reach the internet, but not the network of the host.",
      destinations: [],
      selected: true,
    },
    {
      mode: "allowlist",
      text: "Agents reach only these names.",
      destinations: [...allowlist],
      selected: false,
    },
  ];
}

export const OPEN_NETWORK_TEXT = "Agents then also reach the network of the host.";

export function publishWarning(setting: "ask" | "allow" | "deny"): Found<string> {
  if (setting === "allow") {
    return found("Agents of this project then publish without a further approval.");
  }
  return ABSENT;
}
