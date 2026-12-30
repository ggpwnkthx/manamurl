import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { failure, success } from "../../shared/outcome";
import { hostKind } from "../../shared/records/hosts";
import { workspaceKind } from "../../shared/records/projects";
import { realEnvironment } from "../../testing/isolation";
import { makeLifecycleBench, runControllerChild } from "../../testing/lifecycle-bench";
import { TestClock } from "../../testing/test-clock";
import { defaultScript, startTestSupervisor } from "../../testing/test-supervisor";
import { openHostStream } from "../transport/host-command";
import { WorkspaceLinks } from "./workspace-links";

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

test("LFC-11: a link that cannot open again goes down and tries again", async () => {
  const supervisor = await startTestSupervisor(defaultScript());
  const clock = new TestClock(0);
  let opens = 0;
  let firstProcess: ReturnType<typeof openHostStream> | undefined;
  const links = new WorkspaceLinks({
    clock,
    open: () => {
      opens += 1;
      if (opens === 1) {
        const process = openHostStream(
          { kind: "local", env: { ...realEnvironment } },
          supervisor.argv,
        );
        firstProcess = process;
        return success(process);
      }
      if (opens === 2) {
        return failure("host_not_online", "The host is not online.");
      }
      return success(
        openHostStream({ kind: "local", env: { ...realEnvironment } }, supervisor.argv),
      );
    },
  });
  const workspaceId = "workspace-one";
  try {
    let endCount = 0;
    let resolveEnd: () => void = () => {};
    const firstEnd = new Promise<void>((resolve) => {
      resolveEnd = resolve;
    });
    links.onEnd((id) => {
      if (id === workspaceId) {
        endCount += 1;
        resolveEnd();
      }
    });
    const connected = await links.connect(workspaceId);
    expect(connected.kind).toBe("success");
    if (firstProcess === undefined) {
      throw new Error("the first link process was not made");
    }
    firstProcess.kill();
    await firstEnd;
    expect(endCount).toBe(1);
    const down = links.get(workspaceId);
    expect(down.found).toBe(true);
    if (down.found) {
      expect(down.item.status().state).toBe("down");
    }
    clock.advance(500);
    for (let index = 0; index < 10; index++) {
      await Promise.resolve();
    }
    expect(opens).toBe(2);
    const still = links.get(workspaceId);
    if (still.found) {
      expect(still.item.status().state).toBe("down");
    }
    expect(endCount).toBe(1);
    let resolveOpen: () => void = () => {};
    const reopened = new Promise<void>((resolve) => {
      resolveOpen = resolve;
    });
    const current = links.get(workspaceId);
    if (current.found) {
      const cancel = current.item.onStatusChange((status) => {
        if (status.state === "open") {
          cancel();
          resolveOpen();
        }
      });
    }
    clock.advance(1000);
    await reopened;
    expect(opens).toBe(3);
    const open = links.get(workspaceId);
    if (open.found) {
      expect(open.item.status().state).toBe("open");
    }
  } finally {
    links.close(workspaceId);
    await supervisor.stop();
  }
});
