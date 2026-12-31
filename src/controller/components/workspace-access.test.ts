import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { success } from "../../shared/outcome";
import { projectKind, workspaceKind } from "../../shared/records/projects";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import { benchController, startTestController } from "../../testing/test-controller";
import { type SupervisorScript, startTestSupervisor } from "../../testing/test-supervisor";
import { linkToWorkspace, statusOf, viewsOf } from "./workspace-access";

const SCRIPT: SupervisorScript = {
  protocol: 1,
  instance: "a".repeat(32),
  supports: [],
  needs: [],
  answers: {
    ping: [{ ok: "pong" }],
  },
};

const TERMINAL_SCRIPT: SupervisorScript = {
  protocol: 1,
  instance: "a".repeat(32),
  supports: [],
  needs: [],
  answers: {
    hello: [
      {
        ok: {
          protocol: 1,
          instance: "a".repeat(32),
          revision: 0,
          supports: [],
          needs: [],
          terminals: [
            {
              terminal: "shell-1",
              generation: 1,
              cols: 80,
              rows: 24,
              state: "running",
              exitCode: null,
            },
          ],
        },
      },
    ],
    ping: [{ ok: "pong" }],
  },
};

test("CMP-1: the views use the store of the controller", async () => {
  const testController = await startTestController();
  try {
    await testController.seed();
    expect(testController.controller.hosts.status("local").state).toBe("connecting");
    const views = viewsOf(testController.controller);
    expect(views).toHaveLength(1);
    expect(views[0]?.name).toBe("red");
  } finally {
    await testController.stop();
  }
});

test("CMP-1: a workspace without a link gives a failure", async () => {
  const testController = await startTestController();
  const supervisor = await startTestSupervisor(SCRIPT);
  try {
    const seeded = await testController.seed();
    const missing = linkToWorkspace(testController.controller, seeded.workspaceId);
    expect(missing.kind).toBe("failure");
    if (missing.kind === "failure") {
      expect(missing.reason).toBe("workspace-no-answer");
    }

    const connected = await testController.connect(seeded.workspaceId, supervisor);
    expect(connected.kind).toBe("success");
    const link = linkToWorkspace(testController.controller, seeded.workspaceId);
    expect(link.kind).toBe("success");
    if (link.kind === "success") {
      const ping = await link.value.request("ping", {});
      expect(ping).toEqual(success("pong"));
    }
  } finally {
    await supervisor.stop();
    await testController.stop();
  }
});

test("CMP-1: the status of a link has its terminals", async () => {
  const testController = await startTestController();
  const supervisor = await startTestSupervisor(TERMINAL_SCRIPT);
  try {
    const seeded = await testController.seed();
    const connected = await testController.connect(seeded.workspaceId, supervisor);
    expect(connected.kind).toBe("success");
    const status = statusOf(testController.controller, seeded.workspaceId);
    expect(status.found).toBe(true);
    if (status.found) {
      expect(status.item.terminals().has("shell-1")).toBe(true);
    }
    testController.controller.lifecycle.links.close(seeded.workspaceId);
    expect(statusOf(testController.controller, seeded.workspaceId)).toEqual({ found: false });
  } finally {
    await supervisor.stop();
    await testController.stop();
  }
});

test("CMP-1: the bench and its controller have one store", async () => {
  const bench = await makeLifecycleBench();
  try {
    const workspaceId = await bench.addWorkspace({ name: "blue" });
    const { controller, stop } = await benchController(bench);
    try {
      const views = viewsOf(controller);
      expect(views).toHaveLength(1);
      expect(views[0]?.name).toBe("blue");
      const link = linkToWorkspace(controller, workspaceId);
      expect(link.kind).toBe("failure");
      if (link.kind === "failure") {
        expect(link.reason).toBe("workspace-no-answer");
      }
    } finally {
      await stop();
    }
  } finally {
    await bench.stop();
  }
});

test("CMP-1: a second start on one home finds the records", async () => {
  const home = await mkdtemp(join(tmpdir(), "manamurl-workspace-access-"));
  try {
    const first = await startTestController({ home });
    const seeded = await first.seed();
    await first.controller.stop();

    const second = await startTestController({ home });
    try {
      const project = second.controller.store.get(projectKind, [seeded.projectId]);
      expect(project.found).toBe(true);
      if (project.found) {
        expect(project.item.name).toBe("demo");
      }
      const workspace = second.controller.store.get(workspaceKind, [seeded.workspaceId]);
      expect(workspace.found).toBe(true);
      if (workspace.found) {
        expect(workspace.item.name).toBe("red");
      }
    } finally {
      await second.stop();
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
