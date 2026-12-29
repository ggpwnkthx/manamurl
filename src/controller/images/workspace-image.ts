import { Bug } from "../../shared/bug";
import { PRODUCT_VERSION } from "../../shared/version";
import { type BuildSettings, certificateFiles } from "./base-image";
import type { ImageDefinition } from "./build";
import {
  ADD_AGENT_USER_SH,
  CUSTOM_CONTAINERFILE,
  HELPER_CONTAINERFILE,
  PREPARE_CUSTOM_SH,
  WORKSPACE_CONTAINERFILE,
} from "./image-files";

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

const COMMON_END_MARKER = "# common end";

function customContainerfile(): string {
  const lines = WORKSPACE_CONTAINERFILE.split("\n");
  const markerIndex = lines.indexOf(COMMON_END_MARKER);
  if (markerIndex === -1) {
    throw new Bug(`the workspace Containerfile has no line ${COMMON_END_MARKER}`);
  }
  const commonEnd = lines.slice(markerIndex + 1).join("\n");
  return `${CUSTOM_CONTAINERFILE}${commonEnd}`;
}

export function customWorkspaceImageDefinition(
  from: string,
  base: string,
  programs: ManamurlFiles,
  settings: BuildSettings,
): ImageDefinition {
  return {
    type: "workspace",
    files: definitionFiles(customContainerfile(), programs, [
      {
        path: "scripts/prepare-custom.sh",
        mode: 0o755,
        contents: encoder.encode(PREPARE_CUSTOM_SH),
      },
      {
        path: "scripts/add-agent-user.sh",
        mode: 0o755,
        contents: encoder.encode(ADD_AGENT_USER_SH),
      },
      ...certificateFiles(settings.certificates),
    ]),
    args: { BASE_IMAGE: base, FROM_IMAGE: from },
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
