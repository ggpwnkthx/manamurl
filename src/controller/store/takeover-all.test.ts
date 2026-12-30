import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { systemIdSource } from "../../shared/id-source";
import { failure, type Outcome, success } from "../../shared/outcome";
import { hostKind } from "../../shared/records/hosts";
import type { LifecycleData } from "../../shared/records/lifecycle-data";
import {
  type LifecycleBench,
  makeLifecycleBench,
  setBenchOwner,
} from "../../testing/lifecycle-bench";
import type { WorkspaceView } from "../lifecycle/workspace-view";
import { ownIdentity } from "./controller-identity";
import { planTakeoverAll, takeOverAll } from "./takeover-all";

const ADOPTED: LifecycleData = {
  taskPrompt: "Test task",
  attempt: 1,
  adopted: true,
  promptTyped: false,
  images: { workspace: "w1", helper: "h1" },
};

const OWNER_B = { controllerId: "b".repeat(32), controllerName: "owner b" };
const OWNER_C = { controllerId: "c".repeat(32), controllerName: "owner c" };

function hostIds(bench: LifecycleBench): string[] {
  return bench.deps.store.list(hostKind).map((stored) => stored.value.id);
}

function viewOf(
  bench: LifecycleBench,
  workspaceId: string,
  owner: Outcome<{ controllerId: string; controllerName: string } | null>,
): WorkspaceView {
  const record = bench.read(workspaceId);
  const adopted = record.lifecycle?.adopted ?? false;
  const own = ownIdentity(bench.deps.store);
  return {
    workspaceId,
    name: record.name,
    hostId: record.hostId,
    projectId: record.projectId,
    shown: {
      state: record.state,
      stored: record.state,
      cause: null,
      lastAnswerAt: null,
      adopted,
      networkFault: null,
    },
    explanation: null,
    mainEnd: null,
    owner,
    own:
      owner.kind === "success" &&
      owner.value !== null &&
      owner.value.controllerId === own.controllerId,
  };
}

function ownerPath(bench: LifecycleBench, workspaceId: string): string {
  return join(bench.directory, "owner", workspaceId, "owner.json");
}

test("STO-52: one command takes all workspaces of an owner", async () => {
  const bench = await makeLifecycleBench({ hosts: 2 });
  bench.deps.ids = systemIdSource;
  try {
    const own = ownIdentity(bench.deps.store);
    const hosts = hostIds(bench);
    const firstHost = hosts[0];
    const secondHost = hosts[1];
    if (firstHost === undefined || secondHost === undefined) {
      throw new Error("the bench has fewer than two hosts");
    }
    const taken: string[] = [];
    for (let index = 0; index < 3; index++) {
      const hostId = index === 2 ? secondHost : firstHost;
      const workspaceId = await bench.addWorkspace({
        state: "stopped",
        hostId,
        lifecycle: ADOPTED,
      });
      await setBenchOwner(bench, workspaceId, OWNER_B);
      taken.push(workspaceId);
    }
    const untouched = await bench.addWorkspace({
      state: "stopped",
      hostId: firstHost,
      lifecycle: ADOPTED,
    });
    await setBenchOwner(bench, untouched, OWNER_C);
    const untouchedPath = ownerPath(bench, untouched);
    const untouchedBefore = readFileSync(untouchedPath);

    const views = taken.map((workspaceId) => viewOf(bench, workspaceId, success(OWNER_B)));
    views.push(viewOf(bench, untouched, success(OWNER_C)));
    const planned = await planTakeoverAll(bench.deps, views, OWNER_B.controllerId);
    expect(planned.plans.map((plan) => plan.workspaceId)).toEqual(taken);
    expect(planned.notKnown).toEqual([]);

    const results = await takeOverAll(bench.deps, planned.plans);
    expect(results).toHaveLength(3);
    for (const entry of results) {
      expect(entry.result.kind).toBe("success");
    }
    for (const workspaceId of taken) {
      const record = JSON.parse(readFileSync(ownerPath(bench, workspaceId), "utf8")) as {
        controllerId: string;
      };
      expect(record.controllerId).toBe(own.controllerId);
    }
    expect(readFileSync(untouchedPath).equals(untouchedBefore)).toBe(true);
  } finally {
    await bench.stop();
  }
});

test("STO-53: one failure does not stop the others", async () => {
  const bench = await makeLifecycleBench();
  bench.deps.ids = systemIdSource;
  try {
    const workspaceIds: string[] = [];
    for (let index = 0; index < 3; index++) {
      const workspaceId = await bench.addWorkspace({ state: "stopped", lifecycle: ADOPTED });
      await setBenchOwner(bench, workspaceId, OWNER_B);
      workspaceIds.push(workspaceId);
    }
    const views = workspaceIds.map((workspaceId) => viewOf(bench, workspaceId, success(OWNER_B)));
    const planned = await planTakeoverAll(bench.deps, views, OWNER_B.controllerId);
    expect(planned.plans).toHaveLength(3);
    const second = planned.plans[1];
    if (second === undefined) {
      throw new Error("the plan has no second workspace");
    }
    await setBenchOwner(bench, second.workspaceId, OWNER_C);

    const results = await takeOverAll(bench.deps, planned.plans);
    expect(results.map((entry) => entry.workspaceId)).toEqual(workspaceIds);
    const [firstResult, secondResult, thirdResult] = results;
    expect(firstResult?.result.kind).toBe("success");
    expect(secondResult?.result.kind).toBe("failure");
    if (secondResult?.result.kind === "failure") {
      expect(secondResult.result.reason).toBe("owner_changed");
    }
    expect(thirdResult?.result.kind).toBe("success");
  } finally {
    await bench.stop();
  }
});

test("STO-52: a host without an answer is named", async () => {
  const bench = await makeLifecycleBench({ hosts: 2 });
  bench.deps.ids = systemIdSource;
  try {
    const hosts = hostIds(bench);
    const offlineHost = hosts[1];
    if (offlineHost === undefined) {
      throw new Error("the bench has no second host");
    }
    const originalHostOf = bench.deps.hostOf;
    bench.deps.hostOf = (hostId) =>
      hostId === offlineHost
        ? failure("host_not_online", "The host is not online.")
        : originalHostOf(hostId);
    try {
      const workspaceId = await bench.addWorkspace({
        state: "stopped",
        hostId: offlineHost,
        lifecycle: ADOPTED,
      });
      await setBenchOwner(bench, workspaceId, OWNER_B);
      const views = [viewOf(bench, workspaceId, success(OWNER_B))];
      const planned = await planTakeoverAll(bench.deps, views, OWNER_B.controllerId);
      const named = planned.notKnown.find(
        (entry) => entry.hostId === offlineHost && entry.workspaceId === undefined,
      );
      expect(named).toBeDefined();
      expect(named?.cause.length ?? 0).toBeGreaterThan(0);
    } finally {
      bench.deps.hostOf = originalHostOf;
    }
  } finally {
    await bench.stop();
  }
});

test("STO-52: the own identifier after a lost store", async () => {
  const bench = await makeLifecycleBench();
  bench.deps.ids = systemIdSource;
  try {
    const own = ownIdentity(bench.deps.store);
    const workspaceIds: string[] = [];
    for (let index = 0; index < 2; index++) {
      const workspaceId = await bench.addWorkspace({ state: "stopped", lifecycle: ADOPTED });
      await setBenchOwner(bench, workspaceId, {
        controllerId: own.controllerId,
        controllerName: own.controllerName,
      });
      workspaceIds.push(workspaceId);
    }
    const views = workspaceIds.map((workspaceId) => viewOf(bench, workspaceId, success(own)));
    const planned = await planTakeoverAll(bench.deps, views, own.controllerId);
    expect(planned.plans).toHaveLength(2);

    const results = await takeOverAll(bench.deps, planned.plans);
    expect(results).toHaveLength(2);
    for (const workspaceId of workspaceIds) {
      expect(bench.read(workspaceId).lifecycle?.adopted).toBe(false);
    }
  } finally {
    await bench.stop();
  }
});
