import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { GateRules } from "../../shared/gate-rules";
import { type Outcome, success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { gateReplacement } from "../../shared/records/gate-replacement";
import { makeObjectModel } from "../../testing/object-model";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { TestClock } from "../../testing/test-clock";
import type {
  EngineReply,
  FileReply,
  HostEngine,
  InspectReply,
  ProgramReply,
} from "../containers/host-engine";
import { workspaceLabels } from "../data-model/object-labels";
import { OUT_NETWORK, workspaceNames } from "../data-model/object-names";
import { openStore, type Store } from "../store/store";
import type { ByteProcess } from "../transport/host-command";
import { GATE_OFFSET } from "./gate-container";
import { type ReplacementDeps, type ReplacementInput, replaceGate } from "./gate-replacement";
import { readGateState } from "./probe-gate";
import { resumeReplacement, startReplacement } from "./resume-replacement";
import { addressAt } from "./workspace-network";

const WORKSPACE_ID = "ws123456";
const PROJECT_ID = "prj123456";
const SUBNET = "10.213.7.16/28";
const IMAGE = "localhost/manamurl-test:workspace";
const OLD_RULES: GateRules = { mode: "allowlist", allow: ["listed.test"] };
const NEW_RULES: GateRules = { mode: "allowlist", allow: ["unlisted.test"] };
const OPERATION_ID = "0123456789abcdef0123456789abcdef";

function makeWorkspaceModel(networkName: string) {
  const names = workspaceNames(WORKSPACE_ID);
  const model = makeObjectModel();
  model.objects.push({
    kind: "network",
    name: networkName,
    id: "network-workspace",
    labels: {},
    args: ["network", "create", "--driver", "bridge", "--subnet", SUBNET, networkName],
  });
  model.objects.push({
    kind: "network",
    name: OUT_NETWORK,
    id: "network-out",
    labels: {},
    args: ["network", "create", "--driver", "bridge", "--subnet", "10.213.8.0/28", OUT_NETWORK],
  });
  model.objects.push({
    kind: "container",
    name: names.gate,
    id: "old-gate",
    labels: workspaceLabels({
      workspaceId: WORKSPACE_ID,
      projectId: PROJECT_ID,
      role: "egress",
    }),
    image: IMAGE,
    running: true,
    args: [
      "create",
      "--name",
      names.gate,
      "--network",
      networkName,
      "--ip",
      addressAt(SUBNET, 2),
      "--env",
      `MANAMURL_GATE_RULES=${JSON.stringify(OLD_RULES)}`,
      IMAGE,
    ],
    networks: { [networkName]: addressAt(SUBNET, 2) },
  });
  return { model, names };
}

function inputFor(networkName: string): ReplacementInput {
  return {
    workspaceId: WORKSPACE_ID,
    projectId: PROJECT_ID,
    network: networkName,
    subnet: SUBNET,
    image: IMAGE,
    newRules: NEW_RULES,
    oldRules: OLD_RULES,
  };
}

function depsFor(engine: HostEngine, clock: Clock): ReplacementDeps {
  return {
    engine,
    clock,
    audit: async () => success(true),
    notify: async () => success(true),
  };
}

function withThrowAfter(inner: HostEngine, targetCall: number): HostEngine {
  let count = 0;
  function next<T>(run: () => Promise<T>): Promise<T> {
    count += 1;
    const current = count;
    return run().then((value) => {
      if (current === targetCall) {
        throw new Error("the controller ended");
      }
      return value;
    });
  }
  function nextStream(run: () => ByteProcess): ByteProcess {
    count += 1;
    const current = count;
    const value = run();
    if (current === targetCall) {
      throw new Error("the controller ended");
    }
    return value;
  }
  return {
    facts: inner.facts,
    read: (args): EngineReply => next(() => inner.read(args)),
    change: (args, stdin): EngineReply => next(() => inner.change(args, stdin)),
    run: (args, stdin): ProgramReply => next(() => inner.run(args, stdin)),
    inspect: (kind, name): InspectReply => next(() => inner.inspect(kind, name)),
    readHostFile: (path): FileReply => next(() => inner.readHostFile(path)),
    openStream: (args): ByteProcess => nextStream(() => inner.openStream(args)),
  };
}

async function requireStore(directory: string, clock: Clock): Promise<Store> {
  const opened = await openStore({
    stateDirectory: directory,
    kinds: ALL_RECORD_KINDS,
    clock,
  });
  switch (opened.kind) {
    case "success":
      return opened.value;
    case "failure":
      throw new Error(`the store did not open: ${opened.reason}`);
    case "unknown":
      throw new Error(`the store did not open: ${opened.cause}`);
    default:
      return assertNever(opened);
  }
}

test("EGR-56: an interruption after each step ends with one gate", async () => {
  const networkName = workspaceNames(WORKSPACE_ID).network;
  const input = inputFor(networkName);
  const template = makeWorkspaceModel(networkName);
  const collector = makeRecordingEngine(template.model.answer);
  const completed: Outcome<true, string> = await replaceGate(
    depsFor(collector, new TestClock(0)),
    input,
  );
  expect(completed).toEqual(success(true));
  const commandCount = collector.calls.length;
  expect(commandCount).toBeGreaterThan(0);

  for (let targetCall = 1; targetCall <= commandCount; targetCall += 1) {
    const { model, names } = makeWorkspaceModel(networkName);
    const engine = makeRecordingEngine(model.answer);
    const throwing = withThrowAfter(engine, targetCall);
    const directory = await mkdtemp(join(tmpdir(), "manamurl-resume-replacement-"));
    try {
      const firstClock = new TestClock(1_000);
      const firstStore = await requireStore(directory, firstClock);
      let ended = false;
      try {
        await startReplacement(firstStore, depsFor(throwing, firstClock), OPERATION_ID, input);
      } catch (error) {
        ended = error instanceof Error && error.message === "the controller ended";
      }
      expect(ended).toBe(true);
      expect(firstStore.get(gateReplacement, [WORKSPACE_ID]).found).toBe(true);
      await firstStore.close();

      const reopenedClock = new TestClock(2_000);
      const reopened = await requireStore(directory, reopenedClock);
      try {
        const resumed = await resumeReplacement(
          reopened,
          depsFor(engine, reopenedClock),
          WORKSPACE_ID,
        );
        expect(resumed).toEqual(success(true));
        expect(reopened.get(gateReplacement, [WORKSPACE_ID]).found).toBe(false);

        const containers = model.objects.filter((object) => object.kind === "container");
        expect(containers.map((container) => container.name)).toEqual([names.gate]);
        const gate = containers[0];
        expect(gate?.networks?.[networkName]).toBe(addressAt(SUBNET, GATE_OFFSET));
        const state = await readGateState(engine, names.gate, networkName);
        expect(state.kind).toBe("success");
        if (state.kind === "success") {
          expect(state.value.found).toBe(true);
          if (state.value.found) {
            expect(state.value.item.address).toBe(addressAt(SUBNET, GATE_OFFSET));
            const rules = state.value.item.rules;
            expect(
              rules === JSON.stringify(input.newRules) || rules === JSON.stringify(input.oldRules),
            ).toBe(true);
          }
        }
        const newState = await readGateState(engine, names.newGate, networkName);
        expect(newState.kind).toBe("success");
        if (newState.kind === "success") {
          expect(newState.value.found).toBe(false);
        }
      } finally {
        await reopened.close();
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
});

test("EGR-56: a repeat of the operation has no second effect", async () => {
  const networkName = workspaceNames(WORKSPACE_ID).network;
  const { model } = makeWorkspaceModel(networkName);
  const engine = makeRecordingEngine(model.answer);
  const clock = new TestClock(1_000);
  const directory = await mkdtemp(join(tmpdir(), "manamurl-resume-replacement-"));
  try {
    const store = await requireStore(directory, clock);
    try {
      const deps = depsFor(engine, clock);
      const input = inputFor(networkName);
      const first = await startReplacement(store, deps, OPERATION_ID, input);
      expect(first).toEqual(success(true));
      const second = await startReplacement(store, deps, OPERATION_ID, input);
      expect(second).toEqual(first);
      const creates = engine.calls.filter(
        (call) => call.method === "change" && call.args[0] === "create",
      );
      expect(creates.length).toBe(1);
      const before = engine.calls.length;
      const resumed = await resumeReplacement(store, deps, WORKSPACE_ID);
      expect(resumed).toEqual(success(true));
      expect(engine.calls.length).toBe(before);
    } finally {
      await store.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
