import { startController } from "../../src/controller/components/start-controller";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import { success } from "../../src/shared/outcome";
import { hostKind } from "../../src/shared/records/hosts";
import { projectKind, workspaceKind } from "../../src/shared/records/projects";

async function main(): Promise<void> {
  const seed = process.argv.slice(2).includes("--seed");
  const started = await startController({
    env: process.env,
    clock: systemClock,
    ids: systemIdSource,
  });
  if (started.kind !== "success") {
    process.stderr.write(`${started.message}\n`);
    process.exitCode = 1;
    return;
  }
  const controller = started.value;
  if (seed) {
    const committed = await controller.store.transact((tx) => {
      tx.put(hostKind, {
        id: "aaaaaaaaaa",
        name: "seed-host",
        logins: false,
        maxWorkspaces: 1,
      });
      tx.put(projectKind, {
        id: "bbbbbbbbbb",
        name: "seed",
        source: "seed",
        settings: {},
        approvedAddresses: [],
      });
      tx.put(workspaceKind, {
        id: "cccccccccc",
        name: "seed-workspace",
        projectId: "bbbbbbbbbb",
        hostId: "aaaaaaaaaa",
        state: "stopped",
        role: "independent",
        agentStartMark: "none",
        branch: "main",
        baseCommit: "0000000000000000000000000000000000000000",
        startSettings: {},
        archived: false,
        pinned: false,
      });
      return success(true);
    });
    if (committed.kind !== "success") {
      await controller.stop();
      process.stderr.write(`${committed.message}\n`);
      process.exitCode = 1;
      return;
    }
  }
  process.stdout.write(`READY ${process.pid}\n`);
  await new Promise<void>((resolve) => {
    process.once("SIGTERM", () => {
      void (async () => {
        await controller.stop();
        resolve();
      })();
    });
  });
}

await main();
