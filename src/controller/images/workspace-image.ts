import { Bug } from "../../shared/bug";
import { PRODUCT_VERSION } from "../../shared/version";
import type { BuildSettings } from "./base-image";
import type { ImageDefinition } from "./build";
import { ADD_AGENT_USER_SH, HELPER_CONTAINERFILE, WORKSPACE_CONTAINERFILE } from "./image-files";

export type ManamurlFiles = readonly {
  path: string;
  mode: number;
  contents: Uint8Array;
}[];

const encoder = new TextEncoder();
const PROGRAMS_DIRECTORY = "/opt/manamurl/";

export function productPrograms(): ManamurlFiles {
  return [
    {
      path: "/opt/manamurl/version",
      mode: 0o644,
      contents: encoder.encode(`${PRODUCT_VERSION}\n`),
    },
  ];
}

function programFiles(programs: ManamurlFiles): ImageDefinition["files"] {
  return programs.map((program) => {
    if (!program.path.startsWith(PROGRAMS_DIRECTORY)) {
      throw new Bug(`the program path ${program.path} is not below ${PROGRAMS_DIRECTORY}`);
    }
    return {
      path: `programs/${program.path.slice(1)}`,
      mode: program.mode,
      contents: program.contents,
    };
  });
}

function definitionFiles(
  dockerfile: string,
  programs: ManamurlFiles,
  extra: ImageDefinition["files"] = [],
): ImageDefinition["files"] {
  return [
    { path: "Dockerfile", mode: 0o644, contents: encoder.encode(dockerfile) },
    ...extra,
    ...programFiles(programs),
  ];
}

export function workspaceImageDefinition(
  from: string,
  programs: ManamurlFiles,
  settings: BuildSettings,
): ImageDefinition {
  return {
    type: "workspace",
    files: definitionFiles(WORKSPACE_CONTAINERFILE, programs, [
      {
        path: "scripts/add-agent-user.sh",
        mode: 0o755,
        contents: encoder.encode(ADD_AGENT_USER_SH),
      },
    ]),
    args: { FROM_IMAGE: from },
    labels: {},
    ...(settings.network === undefined ? {} : { network: settings.network }),
  };
}

export function helperImageDefinition(
  from: string,
  programs: ManamurlFiles,
  settings: BuildSettings,
): ImageDefinition {
  return {
    type: "helper",
    files: definitionFiles(HELPER_CONTAINERFILE, programs),
    args: { FROM_IMAGE: from },
    labels: {},
    ...(settings.network === undefined ? {} : { network: settings.network }),
  };
}
