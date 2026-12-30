import { DEFAULT_GLOBAL_SETTINGS } from "../../shared/global-settings";
import { failure, type Outcome, success } from "../../shared/outcome";

export type NetworkMode = "open" | "public" | "allowlist";

export type ModeChoice = {
  mode: NetworkMode;
  selectedBy: "person" | "agent" | "default";
};

export function selectNetworkMode(input: {
  workspace?: ModeChoice;
  project?: ModeChoice;
}): Outcome<NetworkMode, "open_not_selected"> {
  const choice = input.workspace ?? input.project;
  if (choice === undefined) {
    return success("public");
  }
  if (choice.mode === "open" && choice.selectedBy !== "person") {
    return failure("open_not_selected", "a person must select the network mode open");
  }
  return success(choice.mode);
}

export function offerAllowlist(input: { harnessDomains: string[]; registry: string | undefined }): {
  mode: "allowlist";
  destinations: string[];
} {
  let registryName: string | undefined;
  if (input.registry !== undefined) {
    const url = new URL(input.registry);
    const port = url.port === "" || url.port === "80" || url.port === "443" ? "" : `:${url.port}`;
    registryName = `${url.hostname}${port}`;
  }

  const destinations: string[] = [];
  const seen = new Set<string>();
  const add = (name: string): void => {
    if (!seen.has(name)) {
      seen.add(name);
      destinations.push(name);
    }
  };

  for (const name of input.harnessDomains) {
    add(name);
  }
  for (const name of DEFAULT_GLOBAL_SETTINGS.allow) {
    if (name === "registry.npmjs.org" && registryName !== undefined) {
      add(registryName);
    } else {
      add(name);
    }
  }

  return { mode: "allowlist", destinations };
}
