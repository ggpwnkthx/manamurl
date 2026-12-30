import { expect, test } from "bun:test";
import type { StateChanges } from "../../shared/link/state-event";
import { makeLifecycleBench } from "../../testing/lifecycle-bench";
import type { LinkStatus, WorkspaceLink } from "../transport/workspace-link";
import { linkOf, onLinkOpen, onLinkStatus, onStateEvent, openLink } from "./control";

const INSTANCE = "a".repeat(32);

test("CMP-36: a listener gets each new link and its events", async () => {
  const bench = await makeLifecycleBench();
  try {
    const controller = { lifecycle: bench.deps };
    const first = await bench.addWorkspace({ state: "running" });
    const second = await bench.addWorkspace({ state: "running" });
    const opened: { workspaceId: string; link: WorkspaceLink }[] = [];
    const removeOpen = onLinkOpen(controller, (workspaceId, link) => {
      opened.push({ workspaceId, link });
    });
    const portCalls: { workspaceId: string; changes: StateChanges }[] = [];
    let resolvePorts: (() => void) | undefined;
    const portsSeen = new Promise<void>((resolve) => {
      resolvePorts = resolve;
    });
    const removePorts = onStateEvent(controller, "ports", (workspaceId, changes) => {
      portCalls.push({ workspaceId, changes });
      resolvePorts?.();
    });
    const terminalCalls: { workspaceId: string; changes: StateChanges }[] = [];
    const removeTerminals = onStateEvent(controller, "terminals", (workspaceId, changes) => {
      terminalCalls.push({ workspaceId, changes });
    });

    await bench.deps.links.connect(first);
    await bench.deps.links.connect(second);
    expect(opened.map((entry) => entry.workspaceId).sort()).toEqual([first, second].sort());
    const firstLink = bench.deps.links.get(first);
    expect(firstLink.found).toBe(true);
    if (firstLink.found) {
      expect(opened.find((entry) => entry.workspaceId === first)?.link).toBe(firstLink.item);
    }

    const changes: StateChanges = { set: { ports: [] }, removed: [] };
    await bench.supervisor(first).send({
      event: "ports",
      data: { instance: INSTANCE, revision: 1, changes },
    });
    await portsSeen;
    expect(portCalls).toHaveLength(1);
    expect(portCalls[0]?.workspaceId).toBe(first);
    expect(portCalls[0]?.changes).toEqual(changes);
    expect(terminalCalls).toHaveLength(0);

    removePorts();
    removeTerminals();
    let resolveSentinel: (() => void) | undefined;
    const sentinelSeen = new Promise<void>((resolve) => {
      resolveSentinel = resolve;
    });
    const removeSentinel = onStateEvent(controller, "terminals", () => {
      removeSentinel();
      resolveSentinel?.();
    });
    await bench.supervisor(first).send({
      event: "ports",
      data: {
        instance: INSTANCE,
        revision: 2,
        changes: { set: { ports: ["8080"] }, removed: [] },
      },
    });
    await bench.supervisor(first).send({
      event: "terminals",
      data: { instance: INSTANCE, revision: 3, changes: { set: {}, removed: [] } },
    });
    await sentinelSeen;
    expect(portCalls).toHaveLength(1);
    expect(terminalCalls).toHaveLength(0);

    removeOpen();
    const third = await bench.addWorkspace({ state: "running" });
    await bench.deps.links.connect(third);
    expect(opened).toHaveLength(2);
  } finally {
    await bench.stop();
  }
});

test("CMP-36: a link that is down is not open", async () => {
  const bench = await makeLifecycleBench();
  try {
    const controller = { lifecycle: bench.deps };
    const withLink = await bench.addWorkspace({ state: "running" });
    const withoutLink = await bench.addWorkspace({ state: "running" });
    await bench.deps.links.connect(withLink);

    const statuses: { workspaceId: string; status: LinkStatus }[] = [];
    let resolveDown: (() => void) | undefined;
    const downSeen = new Promise<void>((resolve) => {
      resolveDown = resolve;
    });
    const removeStatus = onLinkStatus(controller, (workspaceId, status) => {
      statuses.push({ workspaceId, status });
      if (workspaceId === withLink && status.state === "down") {
        resolveDown?.();
      }
    });

    await bench.supervisor(withLink).stop();
    await downSeen;
    expect(
      statuses.some((entry) => entry.workspaceId === withLink && entry.status.state === "down"),
    ).toBe(true);
    expect(openLink(controller, withLink).found).toBe(false);
    expect(linkOf(controller, withLink).found).toBe(true);
    expect(openLink(controller, withoutLink).found).toBe(false);
    expect(linkOf(controller, withoutLink).found).toBe(false);
    removeStatus();
  } finally {
    await bench.stop();
  }
});
