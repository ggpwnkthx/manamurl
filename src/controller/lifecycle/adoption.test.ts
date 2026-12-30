import { expect, test } from "bun:test";
import type { LogInput } from "../../shared/log/log-entry";
import { projectKind, workspaceKind } from "../../shared/records/projects";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { configLabel, type DiscoveryData } from "../data-model/object-labels";
import { workspaceNames } from "../data-model/object-names";
import type { ContainerData } from "../engine-results/container-list";
import { connectLifecycle } from "./host-events";

const BASE_COMMIT = "a".repeat(40);

function discovery(change: Partial<DiscoveryData> = {}): DiscoveryData {
  return {
    workspaceId: "wsadopt1",
    workspaceName: "adopted-one",
    branch: "main",
    baseCommit: BASE_COMMIT,
    harness: "claude",
    projectId: "proj001",
    projectName: "Project One",
    source: "/srv/repo",
    values: {
      mainBranch: "main",
      publication: "ask",
      networkMode: "public",
      allow: [],
      ports: [],
      pids: 4096,
      nested: false,
    },
    ...change,
  };
}

function managedLabels(data: DiscoveryData): Record<string, string> {
  const config = configLabel(data);
  if (config.kind !== "success") {
    throw new Error(`configLabel failed: ${config.message}`);
  }
  return {
    ...config.value,
    "manamurl.managed": "1",
    "manamurl.workspace": data.workspaceId,
    "manamurl.role": "workspace",
  };
}

function containerOf(
  data: DiscoveryData,
  change: { running?: boolean; image?: string; id?: string } = {},
): ContainerData {
  const running = change.running ?? true;
  const image = change.image ?? "workspace-image:1";
  const labels = managedLabels(data);
  return {
    id: change.id ?? "1".repeat(64),
    name: workspaceNames(data.workspaceId).main,
    labels,
    running,
    image,
    state: running ? "running" : "exited",
    mounts: [],
    addresses: [],
    raw: {
      Config: { Image: image, Labels: labels },
      State: { Running: running, OOMKilled: false },
    },
  };
}

function captureLogs(bench: Awaited<ReturnType<typeof makeLifecycleBench>>): LogInput[] {
  const logs: LogInput[] = [];
  const original = bench.deps.logger.log.bind(bench.deps.logger);
  bench.deps.logger.log = (input) => {
    logs.push(input);
    original(input);
  };
  return logs;
}

test("CMP-30: the list selects the managed containers", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  const logs = captureLogs(bench);
  try {
    const data = discovery({ workspaceId: "wsmanaged1", projectId: bench.projectId });
    const main = containerOf(data);
    const other: ContainerData = {
      id: "f".repeat(64),
      name: "unrelated-container",
      labels: {},
      running: true,
      image: "unrelated-image",
      state: "running",
      mounts: [],
      addresses: [],
      raw: {},
    };
    await lifecycle.reconcile(bench.hostId, [main, other]);
    await lifecycle.settled();
    const workspaces = bench.deps.store.list(workspaceKind);
    expect(workspaces.map((stored) => stored.value.id)).toEqual([data.workspaceId]);
    expect(bench.deps.store.get(workspaceKind, [data.workspaceId]).found).toBe(true);
    expect(logs).toEqual([]);
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("CMP-32: data that fails a check makes no record", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  const logs = captureLogs(bench);
  try {
    const data = discovery({
      workspaceId: "wsbadbr1",
      projectId: "projbad1",
      branch: "a..b",
    });
    const main = containerOf(data);
    await lifecycle.reconcile(bench.hostId, [main]);
    await lifecycle.reconcile(bench.hostId, [main]);
    await lifecycle.reconcile(bench.hostId, [main]);
    await lifecycle.settled();
    expect(bench.deps.store.list(workspaceKind)).toEqual([]);
    expect(bench.deps.store.get(projectKind, ["projbad1"]).found).toBe(false);
    const branchLines = logs.filter(
      (entry) => (entry.cause ?? "").includes("branch") || entry.message.includes("branch"),
    );
    expect(branchLines).toHaveLength(1);
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("LFC-36: a permission in the label is not taken", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const data = discovery({
      workspaceId: "wsperm01",
      projectId: "projnew1",
      values: {
        mainBranch: "dev",
        publication: "allow",
        networkMode: "open",
        allow: ["example.org"],
        ports: [80, 443],
        pids: 99999,
        nested: true,
      },
    });
    await lifecycle.reconcile(bench.hostId, [containerOf(data)]);
    await lifecycle.settled();
    const project = bench.deps.store.get(projectKind, ["projnew1"]);
    expect(project.found).toBe(true);
    if (!project.found) {
      return;
    }
    expect(project.item.settings.publish).toBe("ask");
    expect(project.item.settings.ports).toEqual([]);
    expect(project.item.settings.networkMode).toBe("public");
    expect(project.item.settings.nested).toBe(false);
    expect(Number(project.item.settings.pids)).toBeLessThanOrEqual(4096);
    const workspace = bench.read(data.workspaceId);
    expect(workspace.startSettings.networkMode).toBe("public");
    expect(workspace.startSettings.allow).toEqual([]);
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("LFC-51: an adopted workspace has the mark asked", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const data = discovery({
      workspaceId: "wsmark01",
      projectId: bench.projectId,
      supervisorInstance: "old-supervisor-instance",
    });
    await lifecycle.reconcile(bench.hostId, [containerOf(data)]);
    await lifecycle.settled();
    const record = bench.read(data.workspaceId);
    expect(record.agentStartMark).toBe("asked");
    expect(record.lifecycle?.adopted).toBe(true);
    expect(record).not.toHaveProperty("supervisorInstance");
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("CMP-34: a project keeps one orchestrator", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  const logs = captureLogs(bench);
  try {
    const existingId = await bench.addWorkspace({ role: "orchestrator", state: "stopped" });
    const data = discovery({
      workspaceId: "wsexist1",
      projectId: bench.projectId,
      role: "orchestrator",
    });
    await lifecycle.reconcile(bench.hostId, [containerOf(data)]);
    await lifecycle.settled();
    expect(bench.read(data.workspaceId).role).toBe("independent");
    expect(bench.read(existingId).role).toBe("orchestrator");
    const roleLines = logs.filter(
      (entry) => entry.event === "workspace.adoption_role" && entry.workspace === data.workspaceId,
    );
    expect(roleLines).toHaveLength(1);
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});

test("LFC-13 CMP-30: an adoption changes nothing on the host", async () => {
  const bench = await makeLifecycleBench();
  const lifecycle = connectLifecycle(bench.deps);
  try {
    const data = discovery({ workspaceId: "wsquiet1", projectId: bench.projectId });
    await lifecycle.reconcile(bench.hostId, [containerOf(data)]);
    await lifecycle.settled();
    expect(bench.deps.store.get(workspaceKind, [data.workspaceId]).found).toBe(true);
    const calls = bench.engine.calls();
    expect(calls.every((call) => ["ps", "inspect", "version"].includes(call[0] ?? ""))).toBe(true);
  } finally {
    lifecycle.stop();
    await bench.stop();
  }
});
