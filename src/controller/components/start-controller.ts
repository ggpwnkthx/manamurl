import { homedir, tmpdir } from "node:os";
import type { Clock } from "../../shared/clock";
import type { IdSource } from "../../shared/id-source";
import { failure, type Outcome, success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { PRODUCT_VERSION } from "../../shared/version";
import { controllerFiles } from "../data-model/controller-files";
import { logEvents } from "../diagnostics/events";
import { createLogger, type Logger } from "../diagnostics/logger";
import { createSecretRegistry, type SecretRegistry } from "../diagnostics/redact";
import {
  type ManamurlDirectories,
  makeDirectories,
  resolveDirectories,
} from "../installation/directories";
import { openStore, type Store } from "../store/store";

export type Controller = {
  directories: ManamurlDirectories;
  store: Store;
  logger: Logger;
  clock: Clock;
  ids: IdSource;
  registry: SecretRegistry;
  stop(): Promise<void>;
};

export async function startController(options: {
  env: Record<string, string | undefined>;
  clock: Clock;
  ids: IdSource;
}): Promise<Outcome<Controller, "start_failed">> {
  const getuid = process.getuid;
  if (getuid === undefined) {
    return failure("start_failed", "This platform does not give a user identifier.");
  }
  const directories = resolveDirectories(options.env, homedir(), tmpdir(), getuid());
  const madeDirectories = await makeDirectories(directories);
  if (madeDirectories.kind !== "success") {
    return failure("start_failed", madeDirectories.message);
  }
  const registry = createSecretRegistry();
  const logger = createLogger({
    file: controllerFiles(directories).logFile("controller.log"),
    component: "controller",
    clock: options.clock,
    registry,
    onLogFailure: (message) => {
      process.stderr.write(`The log cannot be written: ${message}\n`);
    },
  });
  const openedStore = await openStore({
    stateDirectory: directories.state,
    kinds: ALL_RECORD_KINDS,
    clock: options.clock,
  });
  if (openedStore.kind !== "success") {
    return failure("start_failed", openedStore.message);
  }
  const store = openedStore.value;
  const removeWriteFailureListener = store.onWriteFailure((writeFailure) => {
    logger.log(logEvents.storeWriteFailed(writeFailure.message));
  });
  const controller: Controller = {
    directories,
    store,
    logger,
    clock: options.clock,
    ids: options.ids,
    registry,
    async stop(): Promise<void> {
      logger.log(logEvents.controllerEnd(PRODUCT_VERSION));
      removeWriteFailureListener();
      await store.close();
    },
  };
  logger.log(logEvents.controllerStart(PRODUCT_VERSION));
  if (store.migration !== undefined) {
    logger.log(logEvents.storeMigration(store.migration.from, store.migration.to));
  }
  for (const badRecord of store.badRecords()) {
    logger.log(logEvents.badRecord(badRecord.kind, badRecord.key, badRecord.cause));
  }
  return success(controller);
}
