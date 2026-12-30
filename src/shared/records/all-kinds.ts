import {
  deviceKind,
  devicePermissionKind,
  forwardKind,
  previewKind,
  publishedBranchKind,
  pullRequestKind,
} from "./connections";
import {
  credentialCopyKind,
  loginKind,
  providerDefinitionKind,
  secretKind,
  usageInterfaceKind,
  usageKind,
} from "./credentials";
import { gateReplacement } from "./gate-replacement";
import {
  controllerIdentityKind,
  harnessOnHostKind,
  harnessVersionKind,
  hostCleanupKind,
  hostKind,
  machineMoveKind,
} from "./hosts";
import {
  activityEventKind,
  keptTextKind,
  ownWordsKind,
  reviewNoteKind,
  seenMarkKind,
  testRunKind,
} from "./kept";
import {
  agentMessageKind,
  publicationRequestKind,
  questionKind,
  queueEntryKind,
  queueStatusKind,
  reportKind,
} from "./messages";
import { OPERATION } from "./operation";
import { projectKind, workspaceKind } from "./projects";
import type { RecordKind } from "./record-kind";
import { agentRunKind, auditResultKind, failedStartKind, removalKind } from "./runs";
import {
  assessmentKind,
  givenSkillKind,
  keptSkillKind,
  librarySkillKind,
  skillDecisionKind,
  skillRepositoryKind,
} from "./skills";
import { attemptKind, goalKind, taskEventKind, taskKind } from "./tasks";
import {
  confirmationRequestKind,
  savedCommandKind,
  scheduleKind,
  scheduleRunKind,
  settingKind,
  templateKind,
} from "./texts";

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
  goalKind,
  taskKind,
  attemptKind,
  taskEventKind,
  queueEntryKind,
  queueStatusKind,
  agentMessageKind,
  questionKind,
  reportKind,
  publicationRequestKind,
  forwardKind,
  previewKind,
  publishedBranchKind,
  pullRequestKind,
  deviceKind,
  devicePermissionKind,
  OPERATION,
  keptTextKind,
  ownWordsKind,
  activityEventKind,
  seenMarkKind,
  reviewNoteKind,
  testRunKind,
  loginKind,
  providerDefinitionKind,
  secretKind,
  credentialCopyKind,
  usageKind,
  usageInterfaceKind,
  librarySkillKind,
  skillRepositoryKind,
  keptSkillKind,
  skillDecisionKind,
  givenSkillKind,
  assessmentKind,
  templateKind,
  savedCommandKind,
  scheduleKind,
  scheduleRunKind,
  settingKind,
  confirmationRequestKind,
  gateReplacement,
];
