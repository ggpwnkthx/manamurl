import { z } from "zod";
import { Timestamp } from "./common";
import { DiscoveryId, HarnessId, HostId, ProviderId, ShortId } from "./identifiers";
import { defineKind, type RecordKind } from "./record-kind";

export const valueRefSchema = z.strictObject({
  file: z.enum(["logins", "keys"]),
  key: z.string(),
});

export type ValueRef = z.infer<typeof valueRefSchema>;

export const loginSchema = z.strictObject({
  id: ShortId,
  provider: ProviderId,
  name: z.string(),
  projects: z.union([z.array(DiscoveryId), z.literal("all")]),
  harnesses: z.array(HarnessId),
  expiresAt: Timestamp.optional(),
  revision: z.number().int().min(0),
  valueRef: valueRefSchema,
});

export type LoginRecord = z.infer<typeof loginSchema>;

export const loginKind: RecordKind<LoginRecord> = defineKind<LoginRecord>({
  name: "login",
  schema: loginSchema,
  key: (value) => [value.id, value.provider],
});

export const providerDefinitionSchema = z.strictObject({
  id: ProviderId,
  name: z.string(),
  protocol: z.string(),
  address: z.string(),
  models: z.array(z.string()),
});

export type ProviderDefinitionRecord = z.infer<typeof providerDefinitionSchema>;

export const providerDefinitionKind: RecordKind<ProviderDefinitionRecord> =
  defineKind<ProviderDefinitionRecord>({
    name: "providerDefinition",
    schema: providerDefinitionSchema,
    key: (value) => [value.id],
  });

export const secretSchema = z.strictObject({
  range: z.union([DiscoveryId, z.literal("all")]),
  name: z.string(),
  changedAt: Timestamp,
  valueRef: valueRefSchema,
});

export type SecretRecord = z.infer<typeof secretSchema>;

export const secretKind: RecordKind<SecretRecord> = defineKind<SecretRecord>({
  name: "secret",
  schema: secretSchema,
  key: (value) => [value.range, value.name],
  refs: (value) => (value.range === "all" ? [] : [{ kind: "project", parts: [value.range] }]),
});

export const credentialCopySchema = z.strictObject({
  credential: z.string(),
  workspaceId: DiscoveryId,
  hostId: HostId,
  revision: z.number().int().min(0),
  at: Timestamp,
});

export type CredentialCopyRecord = z.infer<typeof credentialCopySchema>;

export const credentialCopyKind: RecordKind<CredentialCopyRecord> =
  defineKind<CredentialCopyRecord>({
    name: "credentialCopy",
    schema: credentialCopySchema,
    key: (value) => [value.credential, value.workspaceId],
    refs: (value) => [
      { kind: "workspace", parts: [value.workspaceId] },
      { kind: "host", parts: [value.hostId] },
    ],
  });

export const usageSchema = z.strictObject({
  provider: ProviderId,
  period: z.string(),
  figure: z.number().optional(),
  source: z.string(),
  at: Timestamp,
  endsAt: Timestamp.optional(),
  status: z.enum(["limited", "near", "ok", "unknown"]),
  limitTries: z.number().int().min(0),
  lastTryAt: Timestamp.optional(),
});

export type UsageRecord = z.infer<typeof usageSchema>;

export const usageKind: RecordKind<UsageRecord> = defineKind<UsageRecord>({
  name: "usage",
  schema: usageSchema,
  key: (value) => [value.provider, value.period],
});

export const usageInterfaceSchema = z.strictObject({
  provider: ProviderId,
  permitted: z.boolean(),
});

export type UsageInterfaceRecord = z.infer<typeof usageInterfaceSchema>;

export const usageInterfaceKind: RecordKind<UsageInterfaceRecord> =
  defineKind<UsageInterfaceRecord>({
    name: "usageInterface",
    schema: usageInterfaceSchema,
    key: (value) => [value.provider],
  });
