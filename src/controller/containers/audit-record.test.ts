import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { auditResultKind } from "../../shared/records/runs";
import { openStore } from "../store/store";
import type { AuditResult } from "./audit";
import { auditRecorder, readLastAudit } from "./audit-record";

type CheckState = "ok" | "fail" | "not_known";

function makeResult(time: number, states: readonly CheckState[]): AuditResult {
  return {
    time,
    passed: states.length > 0 && states.every((state) => state === "ok"),
    containers: [
      {
        name: "main",
        role: "workspace",
        checks: states.map((state, index) => ({
          id: `check-${index + 1}`,
          requirement: "ISO-36",
          state,
          found: `ENV=not-stored-${index + 1}`,
        })),
      },
    ],
  };
}

test("ISO-36: the result with each check is in the store", async () => {
  const stateDirectory = await mkdtemp(join(tmpdir(), "manamurl-audit-record-"));
  try {
    const workspaceId = "workspace01";
    const first = await openStore({
      stateDirectory,
      kinds: ALL_RECORD_KINDS,
      clock: systemClock,
    });
    expect(first.kind).toBe("success");
    if (first.kind !== "success") {
      return;
    }
    try {
      const recorded = await auditRecorder(
        first.value,
        workspaceId,
      )(makeResult(100, ["ok", "fail", "not_known"]));
      expect(recorded).toEqual(success(true));
    } finally {
      await first.value.close();
    }

    const second = await openStore({
      stateDirectory,
      kinds: ALL_RECORD_KINDS,
      clock: systemClock,
    });
    expect(second.kind).toBe("success");
    if (second.kind !== "success") {
      return;
    }
    try {
      expect(readLastAudit(second.value, workspaceId)).toEqual({
        found: true,
        item: {
          time: 100,
          passed: false,
          checks: {
            "main/check-1": "ok",
            "main/check-2": "fail",
            "main/check-3": "not_known",
          },
        },
      });

      const replaced = await auditRecorder(
        second.value,
        workspaceId,
      )(makeResult(200, ["ok", "ok", "ok"]));
      expect(replaced).toEqual(success(true));

      const records = second.value.list(auditResultKind);
      expect(records).toHaveLength(1);
      expect(records[0]?.value.at).toBe(200);
      expect(JSON.stringify(records[0]?.value)).not.toContain("not-stored");
      expect(readLastAudit(second.value, workspaceId)).toEqual({
        found: true,
        item: {
          time: 200,
          passed: true,
          checks: {
            "main/check-1": "ok",
            "main/check-2": "ok",
            "main/check-3": "ok",
          },
        },
      });
    } finally {
      await second.value.close();
    }

    const closed = await auditRecorder(
      second.value,
      workspaceId,
    )(makeResult(300, ["ok", "ok", "ok"]));
    expect(closed.kind).not.toBe("success");
  } finally {
    await rm(stateDirectory, { recursive: true, force: true });
  }
});
