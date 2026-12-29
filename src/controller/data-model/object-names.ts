import { Bug } from "../../shared/bug";

const IDENTIFIER = /^[a-z0-9]{6,32}$/;

export const OUT_NETWORK = "manamurl-out";

export const HOST_MARK = "manamurl-host";

function requireIdentifier(id: string): void {
  if (!IDENTIFIER.test(id)) {
    throw new Bug(`${id} is not an identifier`);
  }
}

export function workspaceNames(id: string): {
  main: string;
  network: string;
  gate: string;
  newGate: string;
  engine: string;
  codeVolume: string;
  homeVolume: string;
  engineVolume: string;
  ownerVolume: string;
} {
  requireIdentifier(id);
  const base = `manamurl-${id}`;
  return {
    main: base,
    network: base,
    gate: `${base}-gate`,
    newGate: `${base}-gate-new`,
    engine: `${base}-engine`,
    codeVolume: `${base}-code`,
    homeVolume: `${base}-home`,
    engineVolume: `${base}-engine`,
    ownerVolume: `${base}-owner`,
  };
}

export function repositoryVolumeName(projectId: string): string {
  requireIdentifier(projectId);
  return `manamurl-repo-${projectId}`;
}
