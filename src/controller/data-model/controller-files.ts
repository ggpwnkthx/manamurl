import { join } from "node:path";
import type { ManamurlDirectories } from "../installation/directories";

// The names of files that table 9 of docs/specs/interfaces/data-model.md does not give
// are an addition to the specification.
export type ControllerFiles = {
  readonly store: string;
  readonly controllerIdentity: string;
  readonly serverContact: string;
  readonly modelCatalogCopy: string;
  readonly globalSettings: string;
  readonly harnessDefinitions: string;
  readonly loginFile: string;
  readonly keyFile: string;
  readonly controlSockets: string;
  logFile(name: string): string;
  mirror(projectId: string): string;
  gitExtras(projectId: string): string;
  skillRepository(id: string): string;
};

export function controllerFiles(dirs: ManamurlDirectories): ControllerFiles {
  return {
    store: join(dirs.state, "store.db"),
    controllerIdentity: join(dirs.state, "controller-identity.json"),
    serverContact: join(dirs.state, "server.json"),
    modelCatalogCopy: join(dirs.state, "model-catalog.json"),
    globalSettings: join(dirs.config, "config.json"),
    harnessDefinitions: join(dirs.config, "harnesses.json"),
    loginFile: join(dirs.config, "logins.json"),
    keyFile: join(dirs.config, "keys.json"),
    controlSockets: dirs.controlSockets,
    logFile: (name) => join(dirs.state, name),
    mirror: (projectId) => join(dirs.data, "mirrors", `${projectId}.git`),
    gitExtras: (projectId) => join(dirs.data, "mirrors", `${projectId}.extras`),
    skillRepository: (id) => join(dirs.data, "skills", `${id}.git`),
  };
}
