import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever, Bug } from "../../shared/bug";
import type { Outcome } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import {
  credentialCopyKind,
  loginKind,
  providerDefinitionKind,
  secretKind,
  usageInterfaceKind,
  usageKind,
} from "../../shared/records/credentials";
import { TestClock } from "../../testing/test-clock";
import type { Store } from "../store/store";
import { openStore } from "../store/store";

async function open(directory: string): Promise<Store> {
  const result: Outcome<Store, string> = await openStore({
    stateDirectory: directory,
    kinds: ALL_RECORD_KINDS,
    clock: new TestClock(1_700_000_000_000),
  });
  switch (result.kind) {
    case "success":
      return result.value;
    case "failure":
    case "unknown":
      throw new Bug(`could not open the store: ${result.kind}`);
    default:
      return assertNever(result);
  }
}

test("DAT-9: the records of credentials and usage keep their contents", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-credential-records-"));
  try {
    const login = {
      id: "0123456789",
      provider: "provider-alpha",
      name: "Login Alpha",
      projects: ["aaaaaaaaaa"],
      harnesses: ["harness-alpha"],
      expiresAt: 1_700_000_000_101,
      revision: 3,
      valueRef: { file: "logins" as const, key: "login-alpha" },
    };
    const providerDefinition = {
      id: "provider-alpha",
      name: "Provider Alpha",
      protocol: "openai-compatible",
      address: "https://example.test",
      models: ["model-alpha", "model-beta"],
    };
    const secret = {
      range: "aaaaaaaaaa",
      name: "secret-alpha",
      changedAt: 1_700_000_000_202,
      valueRef: { file: "keys" as const, key: "secret-alpha" },
    };
    const credentialCopy = {
      credential: "0123456789",
      workspaceId: "aaaaaaaaaa",
      hostId: "bbbbbbbbbb",
      revision: 2,
      at: 1_700_000_000_303,
    };
    const usage = {
      provider: "provider-alpha",
      period: "2026-03",
      figure: 42.5,
      source: "provider-api",
      at: 1_700_000_000_404,
      endsAt: 1_700_000_000_505,
      status: "near" as const,
      limitTries: 2,
      lastTryAt: 1_700_000_000_606,
    };
    const usageInterface = {
      provider: "provider-alpha",
      permitted: true,
    };

    const store = await open(directory);
    expect((await store.put(loginKind, login)).kind).toBe("success");
    expect((await store.put(providerDefinitionKind, providerDefinition)).kind).toBe("success");
    expect((await store.put(secretKind, secret)).kind).toBe("success");
    expect((await store.put(credentialCopyKind, credentialCopy)).kind).toBe("success");
    expect((await store.put(usageKind, usage)).kind).toBe("success");
    expect((await store.put(usageInterfaceKind, usageInterface)).kind).toBe("success");
    await store.close();

    const reopened = await open(directory);
    try {
      expect(reopened.list(loginKind).map((record) => record.value)).toEqual([login]);
      expect(reopened.list(providerDefinitionKind).map((record) => record.value)).toEqual([
        providerDefinition,
      ]);
      expect(reopened.list(secretKind).map((record) => record.value)).toEqual([secret]);
      expect(reopened.list(credentialCopyKind).map((record) => record.value)).toEqual([
        credentialCopy,
      ]);
      expect(reopened.list(usageKind).map((record) => record.value)).toEqual([usage]);
      expect(reopened.list(usageInterfaceKind).map((record) => record.value)).toEqual([
        usageInterface,
      ]);
    } finally {
      await reopened.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("DAT-17: a login and a secret record refuse a value field", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-credential-values-"));
  try {
    const token = randomBytes(16).toString("hex");
    const value = randomBytes(16).toString("hex");
    const login = JSON.parse(
      JSON.stringify({
        id: "0123456789",
        provider: "provider-alpha",
        name: "Login Alpha",
        projects: "all",
        harnesses: ["harness-alpha"],
        revision: 1,
        valueRef: { file: "logins", key: "login-alpha" },
        token,
      }),
    );
    const secret = JSON.parse(
      JSON.stringify({
        range: "all",
        name: "secret-alpha",
        changedAt: 1_700_000_000_101,
        valueRef: { file: "keys", key: "secret-alpha" },
        value,
      }),
    );

    const store = await open(directory);
    const loginResult = await store.put(loginKind, login);
    const secretResult = await store.put(secretKind, secret);
    await store.close();

    expect(loginResult.kind).toBe("failure");
    expect(secretResult.kind).toBe("failure");
    if (loginResult.kind === "failure") {
      expect(loginResult.reason).toBe("invalid");
      expect(loginResult.message).toContain("token");
      expect(loginResult.message).not.toContain(token);
    }
    if (secretResult.kind === "failure") {
      expect(secretResult.reason).toBe("invalid");
      expect(secretResult.message).toContain("value");
      expect(secretResult.message).not.toContain(value);
    }

    const database = await readFile(join(directory, "store.db"));
    const walPath = join(directory, "store.db-wal");
    const wal = existsSync(walPath) ? await readFile(walPath) : new Uint8Array();
    expect(database.includes(Buffer.from(token))).toBe(false);
    expect(database.includes(Buffer.from(value))).toBe(false);
    expect(Buffer.from(wal).includes(Buffer.from(token))).toBe(false);
    expect(Buffer.from(wal).includes(Buffer.from(value))).toBe(false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
