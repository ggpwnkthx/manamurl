import {
  controllerIdentityKind,
  harnessOnHostKind,
  harnessVersionKind,
  hostCleanupKind,
  hostKind,
  machineMoveKind,
} from "./hosts";
import { OPERATION } from "./operation";
import { projectKind, workspaceKind } from "./projects";
import type { RecordKind } from "./record-kind";
import { agentRunKind, auditResultKind, failedStartKind, removalKind } from "./runs";

export const ALL_RECORD_KINDS: readonly RecordKind<unknown>[] = [
  controllerIdentityKind,
  machineMoveKind,
  hostKind,
  harnessVersionKind,
  harnessOnHostKind,
  hostCleanupKind,
  projectKind,
  workspaceKind,
  agentRunKind,
  auditResultKind,
  failedStartKind,
  removalKind,
  OPERATION,
];
