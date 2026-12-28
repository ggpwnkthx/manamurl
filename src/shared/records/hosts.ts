import { z } from "zod";
import { Timestamp } from "./common";
import { DiscoveryId, HarnessId, HostId, HostName } from "./identifiers";
import { defineKind, type RecordKind } from "./record-kind";

export const controllerIdentitySchema = z.strictObject({
  controllerId: z.string(),
  schemaVersion: z.number().int().min(0),
});

export type ControllerIdentity = z.infer<typeof controllerIdentitySchema>;

export const controllerIdentityKind: RecordKind<ControllerIdentity> =
  defineKind<ControllerIdentity>({
    name: "controllerIdentity",
    schema: controllerIdentitySchema,
    key: () => ["controller"],
  });

export const machineMoveSchema = z.strictObject({
  oldMachineId: z.string(),
});

export type MachineMove = z.infer<typeof machineMoveSchema>;

export const machineMoveKind: RecordKind<MachineMove> = defineKind<MachineMove>({
  name: "machineMove",
  schema: machineMoveSchema,
  key: () => ["machine"],
});

export const hostSchema = z.strictObject({
  id: HostId,
  name: HostName,
  ssh: z
    .strictObject({
      target: z.string(),
      port: z.number().int().min(1).max(65535).optional(),
      identityFile: z.string().optional(),
    })
    .optional(),
  engine: z.enum(["podman", "docker"]).optional(),
  logins: z.boolean(),
  maxWorkspaces: z.number().int().min(1).max(100),
  mark: z.string().optional(),
  lastGoodCheck: Timestamp.optional(),
});

export type HostRecord = z.infer<typeof hostSchema>;

export const hostKind: RecordKind<HostRecord> = defineKind<HostRecord>({
  name: "host",
  schema: hostSchema,
  key: (value) => [value.id],
});

export const harnessVersionSchema = z.strictObject({
  harness: HarnessId,
  version: z.string(),
  tests: z.record(z.string(), z.enum(["pass", "fail"])),
  current: z.boolean(),
  publishedAt: Timestamp.optional(),
  exception: z.boolean(),
  integrity: z.string().optional(),
  registryAnswerAt: Timestamp.optional(),
});

export type HarnessVersionRecord = z.infer<typeof harnessVersionSchema>;

export const harnessVersionKind: RecordKind<HarnessVersionRecord> =
  defineKind<HarnessVersionRecord>({
    name: "harnessVersion",
    schema: harnessVersionSchema,
    key: (value) => [value.harness, value.version],
  });

export const harnessOnHostSchema = z.strictObject({
  hostId: HostId,
  harness: HarnessId,
  versions: z.array(z.string()),
  lastGoodVersion: z.string().optional(),
  failureCause: z.string().optional(),
  lastGoodImage: z.string().optional(),
});

export type HarnessOnHostRecord = z.infer<typeof harnessOnHostSchema>;

export const harnessOnHostKind: RecordKind<HarnessOnHostRecord> = defineKind<HarnessOnHostRecord>({
  name: "harnessOnHost",
  schema: harnessOnHostSchema,
  key: (value) => [value.hostId, value.harness],
  refs: (value) => [{ kind: "host", parts: [value.hostId] }],
});

export const hostCleanupSchema = z.strictObject({
  hostId: HostId,
  object: z.enum(["container", "volume", "network", "image"]),
  name: z.string(),
  projectId: DiscoveryId.optional(),
});

export type HostCleanupRecord = z.infer<typeof hostCleanupSchema>;

export const hostCleanupKind: RecordKind<HostCleanupRecord> = defineKind<HostCleanupRecord>({
  name: "hostCleanup",
  schema: hostCleanupSchema,
  key: (value) => [value.hostId, value.object, value.name],
  refs: (value) => [{ kind: "host", parts: [value.hostId] }],
});
