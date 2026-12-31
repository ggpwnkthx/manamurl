import type { CommandSpec } from "../command";
import { commandFailure } from "../command-failure";

export const STATUS_COMMANDS: CommandSpec[] = [
  {
    path: ["status"],
    syntax: "status",
    summary: "Lists the hosts, the projects and the workspaces with their states.",
    positionals: { min: 0, max: 0 },
    options: [],
    run: async () =>
      commandFailure(
        "function-not-available",
        "The status is not available.",
        "This version of the program does not have this command.",
      ),
  },
];
