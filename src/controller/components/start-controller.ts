import { homedir, tmpdir } from "node:os";
import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { makeError, renderError } from "../../shared/errors/error-message";
import type { IdSource } from "../../shared/id-source";
import { failure, type Outcome, success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { PRODUCT_VERSION } from "../../shared/version";
import { controllerFiles } from "../data-model/controller-files";
import { logEvents } from "../diagnostics/events";
import { createLogger, type Logger } from "../diagnostics/logger";
import { createProblems, type Problems } from "../diagnostics/problems";
import { createSecretRegistry, type SecretRegistry } from "../diagnostics/redact";
import { newRequestId, unexpectedError } from "../diagnostics/request-errors";
import {
  type ManamurlDirectories,
  makeDirectories,
  resolveDirectories,
} from "../installation/directories";
import { type OpenRefusal, openStore, type Store } from "../store/store";
import { tellLastEnd } from "./fatal";

export type Controller = {
  directories: ManamurlDirectories;
  store: Store;
  logger: Logger;
  clock: Clock;
  ids: IdSource;
  registry: SecretRegistry;
  problems: Problems;
  stop(): Promise<void>;
};

function writeDirectoryNextStep(directory: string): string {
  return `Make sure that you can write to ${directory} and that the disk has free space.`;
}

function failedDirectory(message: string, directories: ManamurlDirectories): string {
  const paths = [
    directories.config,
    directories.state,
    directories.data,
    directories.controlSockets,
  ];
  return paths.find((path) => message.includes(path)) ?? directories.state;
}

function nextStepForRefusal(refusal: OpenRefusal, stateDirectory: string): string {
  switch (refusal) {
    case "not_writable":
      return writeDirectoryNextStep(stateDirectory);
    case "locked":
      return "Stop the other controller, then start this one again.";
    case "migration_failed":
      return "Keep the copy of the store and install the earlier version of Manamurl.";
    case "newer_schema":
      return "Install the newer version of Manamurl again.";
    default:
      return assertNever(refusal);
  }
}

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
    const body = makeError({
      code: "file-not-writable",
      outcome: "failure",
      what: "The controller did not start.",
      cause: { known: true, text: madeDirectories.message },
      next: writeDirectoryNextStep(failedDirectory(madeDirectories.message, directories)),
      request: newRequestId(options.ids),
    });
    return failure("start_failed", renderError(body));
  }
  const problems = createProblems(options.clock);
  const registry = createSecretRegistry();
  const logger = createLogger({
    file: controllerFiles(directories).logFile("controller.log"),
    component: "controller",
    clock: options.clock,
    registry,
    onLogFailure: (message) => {
      process.stderr.write(`The log cannot be written: ${message}\n`);
      problems.raise(
        "log-write",
        makeError({
          code: "file-not-writable",
          outcome: "failure",
          what: "The log cannot be written.",
          cause: { known: true, text: message },
          next: "Make sure that the disk has free space.",
          request: newRequestId(options.ids),
        }),
      );
    },
  });
  let openStoreForCleanup: Store | undefined;
  try {
    const openedStore = await openStore({
      stateDirectory: directories.state,
      kinds: ALL_RECORD_KINDS,
      clock: options.clock,
    });
    if (openedStore.kind !== "success") {
      const refusal: OpenRefusal =
        openedStore.kind === "failure" ? openedStore.reason : "not_writable";
      const body = makeError({
        code: "store-not-writable",
        outcome: "failure",
        what: "The controller did not start.",
        cause: { known: true, text: openedStore.message },
        next: nextStepForRefusal(refusal, directories.state),
        request: newRequestId(options.ids),
      });
      return failure("start_failed", renderError(body));
    }
    const store = openedStore.value;
    openStoreForCleanup = store;
    tellLastEnd({
      stateDirectory: directories.state,
      logger,
      problems,
      ids: options.ids,
    });
    const removeWriteFailureListener = store.onWriteFailure((writeFailure) => {
      logger.log(logEvents.storeWriteFailed(writeFailure.message));
      problems.raise(
        "store-write",
        makeError({
          code: "store-not-writable",
          outcome: "failure",
          what: "The store did not save a change.",
          cause: { known: true, text: writeFailure.message },
          next: "Make sure that the disk has free space.",
          request: newRequestId(options.ids),
        }),
      );
    });
    const controller: Controller = {
      directories,
      store,
      logger,
      clock: options.clock,
      ids: options.ids,
      registry,
      problems,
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
  } catch (error) {
    logger.log(logEvents.controllerFatal(describeError(error)));
    if (openStoreForCleanup !== undefined) {
      await openStoreForCleanup.close();
    }
    const request = newRequestId(options.ids);
    const body = unexpectedError(logger, request, "The controller did not start.", error);
    return failure("start_failed", renderError(body));
  }
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    if (error.stack === undefined) {
      return `${error.name}: ${error.message}`;
    }
    return `${error.message}\n${error.stack}`;
  }
  return String(error);
}
