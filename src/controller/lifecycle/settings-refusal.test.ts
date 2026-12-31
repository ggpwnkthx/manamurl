import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { assertNever } from "../../shared/bug";
import { systemClock } from "../../shared/clock";
import { known, notKnown } from "../../shared/known";
import { success } from "../../shared/outcome";
import type { KnownValues } from "../../shared/project-settings";
import { workspaceKind } from "../../shared/records/projects";
import { type LifecycleBench, makeLifecycleBench } from "../../testing/lifecycle-bench";
import { controllerFiles } from "../data-model/controller-files";
import { makeMirror } from "../git-flow/mirror";
import type { HostFacts } from "../hosts/examination";
import { productBuild } from "../images/product-build";
import { createWorkspace } from "./create-workspace";
import type { LifecycleDeps } from "./start";

function depsWithHostFacts(bench: LifecycleBench): LifecycleDeps {
  const base = bench.deps;
  const at = bench.clock.now();
  const facts: HostFacts = {
    engine: {
      kind: "podman",
      version: known("5.7.0", at),
      rootless: known(true, at),
      userNamespace: notKnown("not needed"),
      seccomp: known(true, at),
      apparmor: notKnown("not needed"),
      selinux: notKnown("not needed"),
      volumeLocation: notKnown("not needed"),
      remoteClient: notKnown("not needed"),
    },
    system: {
      processor: known("x86_64", at),
      processors: known(4, at),
      memoryBytes: known(8_000_000_000, at),
      system: known("linux 6", at),
      podmanAppArmorProfile: notKnown("not needed"),
      maxUserNamespaces: known(1000, at),
      tunDevice: known("open", at),
      fuseDevice: known("open", at),
      kernelSeccomp: known(true, at),
      appArmorRestrictsUserNamespaces: known("no", at),
      endsProcessesAtLogout: notKnown("not needed"),
    },
    mark: known("host-mark", at),
    at,
  };
  return {
    ...base,
    hostOf(hostId) {
      const result = base.hostOf(hostId);
      switch (result.kind) {
        case "success": {
          const host = result.value;
          return success({
            ...host,
            status: () => ({ ...host.status(), facts }),
          });
        }
        case "failure":
        case "unknown":
          return result;
        default:
          return assertNever(result);
      }
    },
  };
}

async function originPath(bench: LifecycleBench): Promise<string> {
  const storedProject = bench.deps.projects.get(bench.projectId);
  if (!storedProject.found) {
    throw new Error(`There is no project ${bench.projectId}.`);
  }
  return storedProject.item.source;
}

async function ensureMirror(bench: LifecycleBench): Promise<string> {
  const mirror = controllerFiles(bench.deps.dirs).mirror(bench.projectId);
  await mkdir(dirname(mirror), { recursive: true });
  const origin = await originPath(bench);
  const made = await makeMirror(bench.clock, mirror, origin);
  if (made.kind !== "success") {
    throw new Error(made.message);
  }
  return mirror;
}

test("PRJ-25: a bad file at the start of the controller refuses a workspace", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-settings-refusal-"));
  try {
    const settingsPath = join(directory, "config.json");
    await writeFile(settingsPath, "{");
    const bench = await makeLifecycleBench({ directory, steps: [] });
    try {
      const result = await createWorkspace(depsWithHostFacts(bench), {
        projectId: bench.projectId,
        hostId: bench.hostId,
        taskPrompt: "Fix it",
      });
      expect(result.kind).toBe("failure");
      if (result.kind !== "failure") {
        throw new Error("a bad settings file did not refuse the workspace");
      }
      expect(result.reason).toBe("settings_not_correct");
      expect(
        result.message.startsWith(`The global settings file ${settingsPath} is not correct.`),
      ).toBe(true);
      expect(bench.deps.store.list(workspaceKind).length).toBe(0);
      expect(bench.engine.calls()).toEqual([]);
    } finally {
      await bench.stop();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("PRJ-24: a file that became bad keeps the last values for a new workspace", async () => {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-settings-refusal-"));
  try {
    const settingsPath = join(directory, "config.json");
    await writeFile(settingsPath, JSON.stringify({ build: { registry: "http://127.0.0.1:9" } }));
    const bench = await makeLifecycleBench({ directory, steps: [] });
    try {
      await ensureMirror(bench);
      const deps = depsWithHostFacts(bench);
      await writeFile(settingsPath, "{");
      const started = systemClock.now();
      while (deps.settings().errors.length === 0) {
        if (systemClock.now() - started > 5000) {
          throw new Error("the settings file change was not seen within 5000 ms");
        }
        await new Promise<void>((resolve) => {
          systemClock.after(20, resolve);
        });
        bench.clock.advance(100);
      }
      expect(deps.settings().errors).toHaveLength(1);

      const result = await createWorkspace(deps, {
        projectId: bench.projectId,
        hostId: bench.hostId,
        taskPrompt: "Fix it",
      });
      expect(result.kind).toBe("success");
      if (result.kind !== "success") {
        throw new Error(result.message);
      }
      const built = await productBuild(deps.settings().settings, [], "x86_64");
      expect(built.kind).toBe("success");
      if (built.kind !== "success") {
        throw new Error(built.message);
      }
      expect(built.value.settings.registry).toBe("http://127.0.0.1:9");
    } finally {
      await bench.stop();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("PRJ-18: a project setting that is not correct refuses the start", async () => {
  const bench = await makeLifecycleBench({ steps: [] });
  try {
    const updated = await bench.deps.projects.update(bench.projectId, (old) =>
      success({ ...old, settings: { ...old.settings, harness: "harness-x" } }),
    );
    expect(updated.kind).toBe("success");
    if (updated.kind !== "success") {
      throw new Error(updated.message);
    }
    const knownValues: KnownValues = {
      harness: "claude",
      hosts: new Set([bench.hostId]),
      branches: new Set(["main"]),
      harnesses: new Set(),
      modelPermitted: () => true,
    };
    const result = await createWorkspace(depsWithHostFacts(bench), {
      projectId: bench.projectId,
      hostId: bench.hostId,
      taskPrompt: "Fix it",
      known: knownValues,
    });
    expect(result.kind).toBe("failure");
    if (result.kind !== "failure") {
      throw new Error("a bad project setting did not refuse the start");
    }
    expect(result.reason).toBe("setting_not_correct");
    expect(result.message.startsWith('Harness: "harness-x" is not correct.')).toBe(true);
    expect(bench.deps.store.list(workspaceKind).length).toBe(0);
    expect(bench.engine.calls()).toEqual([]);
  } finally {
    await bench.stop();
  }
});
