import type { Clock } from "../../shared/clock";
import type { SshSettings } from "./ssh-arguments";

export type SshRoute = {
  kind: "ssh";
  ssh: SshSettings;
  directory: string;
  env?: Record<string, string>;
  withoutEnv?: readonly string[];
};

export function makeSshRoute(
  ssh: SshSettings,
  options: { directory: string; clock: Clock; env?: Record<string, string> },
): SshRoute {
  void options.clock;
  return {
    kind: "ssh",
    ssh,
    directory: options.directory,
    ...(options.env === undefined ? {} : { env: options.env }),
  };
}
