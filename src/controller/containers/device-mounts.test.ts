import { expect, test } from "bun:test";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { makeRecordingEngine } from "../../testing/recording-engine";
import type { AuditCheck } from "./audit-report";
import type { ContainerRole } from "./container-spec";
import { checkDeviceMounts } from "./device-mounts";

const REPORT = { OCIConfigPath: "/run/config.json" };

function engineReturning(answer: Outcome<string, string>) {
  return makeRecordingEngine((call) => {
    if (call.method === "readHostFile") {
      return answer;
    }
    throw new Error(`unexpected call ${call.method}`);
  });
}

function engineWithMounts(mounts: unknown[]) {
  return engineReturning(success(JSON.stringify({ mounts })));
}

async function runCheck(
  engine: ReturnType<typeof makeRecordingEngine>,
  role: ContainerRole,
  report: unknown,
): Promise<AuditCheck> {
  const result = await checkDeviceMounts(engine, role, report);
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  return result.value;
}

test("ISO-34: a bind mount of a device is refused", async () => {
  const workspace = await runCheck(
    engineWithMounts([
      { destination: "/dev/test", type: "bind", source: "/dev/null", options: ["rbind"] },
    ]),
    "workspace",
    REPORT,
  );
  expect(workspace.id).toBe("device-mounts");
  expect(workspace.requirement).toBe("ISO-34");
  expect(workspace.state).toBe("fail");
  expect(workspace.found).toBe("/dev/null /dev/test");

  const engineAllowed = await runCheck(
    engineWithMounts([
      { destination: "/dev/fuse", type: "bind", source: "/dev/fuse", options: ["rbind"] },
      { destination: "/dev/net/tun", type: "bind", source: "/dev/net/tun", options: ["rbind"] },
    ]),
    "engine",
    REPORT,
  );
  expect(engineAllowed.state).toBe("ok");

  const engineRefused = await runCheck(
    engineWithMounts([
      { destination: "/dev/kvm", type: "bind", source: "/dev/kvm", options: ["rbind"] },
    ]),
    "engine",
    REPORT,
  );
  expect(engineRefused.state).toBe("fail");
  expect(engineRefused.found).toBe("/dev/kvm /dev/kvm");
});

test("ISO-34: a configuration that cannot be read does not pass", async () => {
  const noPath = await runCheck(
    makeRecordingEngine((call) => {
      throw new Error(`unexpected call ${call.method}`);
    }),
    "workspace",
    {},
  );
  expect(noPath.state).toBe("fail");

  const failedRead = await runCheck(
    engineReturning(failure("absent", "the file is absent")),
    "workspace",
    REPORT,
  );
  expect(failedRead.state).toBe("fail");
  expect(failedRead.found).toContain("the file is absent");

  const unknownRead = await runCheck(
    engineReturning(unknown("no_answer", "no file answer")),
    "workspace",
    REPORT,
  );
  expect(unknownRead.state).toBe("not_known");
  expect(unknownRead.found).toContain("no file answer");

  const notJson = await runCheck(engineReturning(success("not json")), "workspace", REPORT);
  expect(notJson.state).toBe("fail");

  const noMounts = await runCheck(
    engineReturning(success(JSON.stringify({ linux: {} }))),
    "workspace",
    REPORT,
  );
  expect(noMounts.state).toBe("fail");

  for (const check of [noPath, failedRead, unknownRead, notJson, noMounts]) {
    expect(check.state).not.toBe("ok");
  }
});

test("ISO-34: a container without a device passes", async () => {
  const check = await runCheck(
    engineWithMounts([
      {
        destination: "/dev/shm",
        type: "bind",
        source: "/var/lib/containers/storage/overlay/shm",
        options: ["bind"],
      },
      {
        destination: "/workspace",
        type: "bind",
        source: "/var/lib/containers/storage/volumes/code/_data",
        options: ["bind"],
      },
    ]),
    "workspace",
    REPORT,
  );
  expect(check.state).toBe("ok");
  expect(check.found).toBe("2 mounts");
});
