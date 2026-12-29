import { endAfterError } from "../../src/controller/components/fatal";
import { startController } from "../../src/controller/components/start-controller";
import { logEvents } from "../../src/controller/diagnostics/events";
import { newRequestId } from "../../src/controller/diagnostics/request-errors";
import { enginePrograms } from "../../src/controller/hosts/select-engine";
import { systemClock } from "../../src/shared/clock";
import { systemIdSource } from "../../src/shared/id-source";
import { success } from "../../src/shared/outcome";
import { hostKind } from "../../src/shared/records/hosts";
import { projectKind, workspaceKind } from "../../src/shared/records/projects";

function describeError(error: unknown): string {
  if (error instanceof Error) {
    if (error.stack === undefined) {
      return `${error.name}: ${error.message}`;
    }
    return `${error.message}\n${error.stack}`;
  }
  return String(error);
}

async function main(): Promise<void> {
  const seed = process.argv.slice(2).includes("--seed");
  const fatal = process.argv.slice(2).includes("--fatal");
  const withHosts = process.argv.slice(2).includes("--hosts");
  const started = await startController({
    env: process.env,
    clock: systemClock,
    ids: systemIdSource,
    ...(withHosts ? { programs: enginePrograms({ kind: "local" }, systemClock) } : {}),
  });
  if (started.kind !== "success") {
    process.stderr.write(`${started.message}\n`);
    process.exitCode = 1;
    return;
  }
  const controller = started.value;
  const reportProcessError = (error: unknown): void => {
    const request = newRequestId(systemIdSource);
    controller.logger.log(logEvents.errorOutsideRequest("process", request, describeError(error)));
  };
  process.on("uncaughtException", (error) => reportProcessError(error));
  process.on("unhandledRejection", (reason) => reportProcessError(reason));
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
  if (fatal) {
    endAfterError(controller.logger, new Error("test end"), process.exit);
    return;
  }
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
