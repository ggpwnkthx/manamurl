import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hostKind } from "../../shared/records/hosts";
import { workspaceKind } from "../../shared/records/projects";
import { makeLifecycleBench, runControllerChild } from "../../testing/lifecycle-bench";
import { defaultScript } from "../../testing/test-supervisor";

test("LFC-3: the store has creating before the first engine command", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-workspace-links-"));
  const setup = await makeLifecycleBench({ directory });
  const workspaceId = await setup.addWorkspace();
  await setup.stop();
  const child = runControllerChild(directory, ["--hold", "create", "start", workspaceId]);
  try {
    await child.waitFor("held");
    await child.kill();
    const verify = await makeLifecycleBench({ directory });
    try {
      expect(verify.read(workspaceId).state).toBe("creating");
    } finally {
      await verify.stop();
    }
  } finally {
    await child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test("LFC-3: a workspace has one link", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace();
    const first = await bench.deps.links.connect(workspaceId);
    const second = await bench.deps.links.connect(workspaceId);
    expect(first.kind).toBe("success");
    expect(second.kind).toBe("success");
    if (first.kind === "success" && second.kind === "success") {
      expect(first.value.instance).toBe(second.value.instance);
    }
    const helloRequests = (await bench.received()).filter((call) => call.method === "hello");
    expect(helloRequests).toHaveLength(1);
  } finally {
    await bench.stop();
  }
});

test("LFC-11: a supervisor without an answer is not known", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace();
    bench.setSupervisor(defaultScript({ answers: { hello: [{ silent: true }] } }));
    const connecting = bench.deps.links.connect(workspaceId);
    bench.clock.advance(60000);
    const result = await connecting;
    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("no_answer");
    }
    expect(bench.deps.links.get(workspaceId).found).toBe(false);
  } finally {
    await bench.stop();
  }
});

test("LFC-3: the bench gives a second controller the same data", async () => {
  const bench = await makeLifecycleBench({ hosts: 2, workspaces: 3 });
  try {
    expect(bench.deps.store.list(hostKind)).toHaveLength(2);
    const beforeRecords = bench.deps.store.list(workspaceKind);
    expect(beforeRecords).toHaveLength(3);
    expect(beforeRecords.every((record) => record.value.state === "running")).toBe(true);
    bench.clock.advance(5);
    const at = bench.clock.now();
    await bench.engine.change(["create", "x"]);
    const commands = bench.commands();
    expect(commands.length).toBeGreaterThan(0);
    expect(commands[commands.length - 1]?.at).toBe(at);
    const oldDeps = bench.deps;
    await bench.restartController();
    expect(bench.deps).not.toBe(oldDeps);
    const afterRecords = bench.deps.store.list(workspaceKind);
    expect(afterRecords.map((record) => record.value.id)).toEqual(
      beforeRecords.map((record) => record.value.id),
    );
    expect(afterRecords.every((record) => record.value.state === "running")).toBe(true);
    expect(bench.commands()).toEqual(commands);
  } finally {
    await bench.stop();
  }
});
