import { accessSync, constants, readFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import { makeError, renderError } from "../../shared/errors/error-message";
import type { IdSource } from "../../shared/id-source";
import { ABSENT, type Found, failure, found, type Outcome, success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { controllerIdentityKind } from "../../shared/records/hosts";
import { newLongId } from "../../shared/records/identifiers";
import { workspaceKind } from "../../shared/records/projects";
import { PRODUCT_VERSION } from "../../shared/version";
import { controllerFiles } from "../data-model/controller-files";
import { logEvents } from "../diagnostics/events";
import { createLogger, type Logger } from "../diagnostics/logger";
import { createProblems, type Problems } from "../diagnostics/problems";
import { createSecretRegistry, type SecretRegistry } from "../diagnostics/redact";
import { newRequestId, unexpectedError } from "../diagnostics/request-errors";
import type { EngineAccess } from "../engine-results/engine";
import { createRefresher, type Refresher } from "../git-flow/refresh";
import { ensureLocalHost, LOCAL_HOST_ID, openHostRecords } from "../hosts/host-records";
import { createHostService, type HostService, localAccess } from "../hosts/host-service";
import { type EnginePrograms, enginePrograms } from "../hosts/select-engine";
import { createImageBuilder } from "../images/image-builder";
import { productBuild } from "../images/product-build";
import {
  type ManamurlDirectories,
  makeDirectories,
  resolveDirectories,
} from "../installation/directories";
import { machineIdentifier, readMachineValue } from "../installation/machine-id";
import { examineEngines, firstStartText } from "../installation/machine-programs";
import type { AgentCommands } from "../lifecycle/agent-start";
import { connectLifecycle, onHostOnline } from "../lifecycle/host-events";
import { type OpenLink, openLifecycle } from "../lifecycle/open-lifecycle";
import type { LifecycleDeps } from "../lifecycle/start";
import { openProjectRecords } from "../projects/project-records";
import {
  createProjectService,
  type ProjectService,
  removeUnfinishedMirrors,
} from "../projects/project-service";
import { openSettingsFile, type SettingsFile, type SettingsState } from "../settings/settings-file";
import { tellSettings } from "../settings/settings-problems";
import { decideIdentity, readIdentityFile, writeIdentityFile } from "../store/controller-identity";
import type { StoreFaults } from "../store/faults";
import { CONTROLLER_SCHEMA_VERSION, type OpenRefusal, openStore, type Store } from "../store/store";
import { tellLastEnd } from "./fatal";
import { countRunningOfProject } from "./project-count";

export type Controller = {
  directories: ManamurlDirectories;
  store: Store;
  logger: Logger;
  clock: Clock;
  ids: IdSource;
  registry: SecretRegistry;
  problems: Problems;
  hosts: HostService;
  settings: SettingsFile;
  projects: ProjectService;
  refresher: Refresher;
  stop(): Promise<void>;
  lifecycle: LifecycleDeps;
};

function canReadFile(path: string): boolean {
  try {
    accessSync(path, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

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
  programs?: EnginePrograms;
  agent?: AgentCommands;
  faults?: StoreFaults;
  openLink?: OpenLink;
}): Promise<Outcome<Controller, string>> {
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
  let openSettingsForCleanup: SettingsFile | undefined;
  try {
    const openedStore = await openStore({
      stateDirectory: directories.state,
      kinds: ALL_RECORD_KINDS,
      clock: options.clock,
      ...(options.faults === undefined ? {} : { faults: options.faults }),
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
    const machine = await machineIdentifier({
      stateDir: directories.state,
      ids: options.ids,
      readValue: () => readMachineValue(options.env),
    });
    switch (machine.kind) {
      case "success":
        break;
      case "failure": {
        await store.close();
        openStoreForCleanup = undefined;
        const message =
          machine.reason === "no_machine_value"
            ? 'Manamurl cannot read the machine value in /etc/machine-id. Next step: give this machine a value, for example with "systemd-machine-id-setup", or set MANAMURL_MACHINE_VALUE to 32 hexadecimal digits.'
            : machine.message;
        return failure("identity", message);
      }
      case "unknown": {
        await store.close();
        openStoreForCleanup = undefined;
        return failure("identity", machine.message);
      }
      default:
        return assertNever(machine);
    }
    const fileOutcome = await readIdentityFile(directories);
    const storedIdentity = store.get(controllerIdentityKind, ["controller"]);
    const storeIdentity: Found<string> = storedIdentity.found
      ? found(storedIdentity.item.controllerId)
      : ABSENT;
    const stateDirectory = await realpath(directories.state);
    const identityDecision = decideIdentity(
      storeIdentity,
      fileOutcome,
      () => newLongId(options.ids),
      { machine: machine.value, stateDirectory },
    );
    const identityPath = controllerFiles(directories).controllerIdentity;
    if ("stop" in identityDecision) {
      await store.close();
      openStoreForCleanup = undefined;
      switch (identityDecision.stop) {
        case "file_not_readable":
          return failure(
            "identity",
            `The controller identity file ${identityPath} cannot be read: ${identityDecision.cause}`,
          );
        case "identifiers_differ":
          return failure(
            "identity",
            `The controller identity file ${identityPath} has a different controller identifier from the store: ${identityDecision.cause}.`,
          );
        case "copied":
          return failure(
            "identity",
            `These Manamurl directories are a copy: ${identityDecision.cause}. Two controllers with one identifier give contrary commands to one workspace. Next step: do a machine move, or request a new controller identifier for this copy.`,
          );
        default:
          return assertNever(identityDecision.stop);
      }
    }
    if (identityDecision.writeStore) {
      const written = await store.put(controllerIdentityKind, {
        controllerId: identityDecision.use,
        schemaVersion: CONTROLLER_SCHEMA_VERSION,
      });
      if (written.kind !== "success") {
        await store.close();
        openStoreForCleanup = undefined;
        return failure(
          "identity",
          `The controller identity could not be written to the store: ${written.message}`,
        );
      }
    }
    if (identityDecision.writeFile) {
      const written = await writeIdentityFile(directories, {
        controllerId: identityDecision.use,
        machine: machine.value,
        stateDirectory,
      });
      if (written.kind !== "success") {
        await store.close();
        openStoreForCleanup = undefined;
        return failure(
          "identity",
          `The controller identity file ${identityPath} could not be written: ${written.message}`,
        );
      }
    }
    const records = openHostRecords(store, options.ids);
    const hadLocalHost = records.get(LOCAL_HOST_ID).found;
    const ensuredLocalHost = await ensureLocalHost(store);
    switch (ensuredLocalHost.kind) {
      case "success":
        break;
      case "failure":
      case "unknown": {
        const body = makeError({
          code: "store-not-writable",
          outcome: ensuredLocalHost.kind === "failure" ? "failure" : "not known",
          what: "The controller did not start.",
          cause:
            ensuredLocalHost.kind === "failure"
              ? { known: true, text: ensuredLocalHost.message }
              : { known: false },
          next: writeDirectoryNextStep(directories.state),
          request: newRequestId(options.ids),
        });
        await store.close();
        return failure("start_failed", renderError(body));
      }
      default:
        return assertNever(ensuredLocalHost);
    }
    const settingsPath = controllerFiles(directories).globalSettings;
    const reportSettings = (state: SettingsState): void => {
      tellSettings(problems, state, settingsPath, options.ids);
      if (state.errors.length === 0 && state.unknownNames.length === 0) {
        return;
      }
      const problem = problems.present().find((entry) => entry.key === "global-settings");
      if (problem !== undefined) {
        logger.log(logEvents.settingsNotCorrect(problem.error.cause));
      }
    };
    const settings = openSettingsFile({
      path: settingsPath,
      clock: options.clock,
      onChange: reportSettings,
    });
    openSettingsForCleanup = settings;
    reportSettings(settings.state());
    const engineProgramsForLocal =
      options.programs ?? enginePrograms({ kind: "local" }, options.clock);
    const accessOf = localAccess(engineProgramsForLocal, options.clock, options.ids);
    let lifecycleEvents: ReturnType<typeof connectLifecycle> | undefined;
    const hosts = createHostService({
      store,
      records,
      clock: options.clock,
      ids: options.ids,
      accessOf,
      countWorkspaces: (hostId) =>
        store.list(workspaceKind).filter((stored) => stored.value.hostId === hostId).length,
      countRunning: (hostId) =>
        store
          .list(workspaceKind)
          .filter((stored) => stored.value.hostId === hostId && stored.value.state === "running")
          .length,
      canRead: canReadFile,
      onOnline: (hostId) => {
        void onHostOnline(lifecycle, hostId);
      },
      reconcile: (hostId, containers) => {
        if (lifecycleEvents === undefined) {
          return Promise.resolve();
        }
        return lifecycleEvents.reconcile(hostId, containers);
      },
      problems,
    });
    await removeUnfinishedMirrors(directories);
    const projectRecords = openProjectRecords(store);
    const refresher = createRefresher({
      clock: options.clock,
      records: projectRecords,
      directories,
      countRunning: (projectId) => countRunningOfProject(store, projectId),
    });
    refresher.start();
    const engineOf = (hostId: string): Outcome<EngineAccess, "host_not_online"> => {
      const status = hosts.status(hostId);
      const access = hosts.access(hostId);
      const host = records.get(hostId);
      if (status.state !== "online" || access.kind !== "success" || !host.found) {
        return failure("host_not_online", "The host is not online.");
      }
      const kind = host.item.engine ?? status.facts?.engine.kind;
      if (kind === undefined) {
        return failure("host_not_online", "The host is not online.");
      }
      return success(access.value.programs[kind]);
    };
    const projects = createProjectService({
      records: projectRecords,
      store,
      directories,
      clock: options.clock,
      ids: options.ids,
      hostIds: () => records.list().map((host) => host.id),
      engineOf,
      refresher,
      harnessDestinations: () => [],
    });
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
    const builder = createImageBuilder();
    let lifecycle: LifecycleDeps;
    const controller: Controller = {
      directories,
      store,
      logger,
      clock: options.clock,
      ids: options.ids,
      registry,
      problems,
      hosts,
      settings,
      projects,
      refresher,
      get lifecycle(): LifecycleDeps {
        return lifecycle;
      },
      async stop(): Promise<void> {
        for (const stored of store.list(workspaceKind)) {
          const workspaceId = stored.value.id;
          if (lifecycle.locks.busy(workspaceId).found) {
            await lifecycle.locks.abort(workspaceId, "controller_end");
          }
        }
        for (const stored of store.list(workspaceKind)) {
          lifecycle.links.close(stored.value.id);
        }
        await refresher.stop();
        settings.close();
        hosts.stopChecks();
        logger.log(logEvents.controllerEnd(PRODUCT_VERSION));
        removeWriteFailureListener();
        await store.close();
      },
    };
    lifecycle = openLifecycle(controller, {
      clock: options.clock,
      ids: options.ids,
      hosts,
      projects: projectRecords,
      refresher,
      builder,
      images: async (host) =>
        await productBuild(
          settings.state().settings,
          [
            {
              path: "/opt/manamurl/bin/manamurl",
              mode: 0o755,
              contents: new Uint8Array(readFileSync("dist/manamurl-container")),
            },
          ],
          host.engine.facts.architecture,
        ),
      accessOf,
      settings: () => settings.state(),
      agent: options.agent ?? {
        first: () => ["bash"],
        resume: () => ["bash"],
        env: {},
        promptRoute: "terminal",
      },
      ...(options.openLink === undefined ? {} : { openLink: options.openLink }),
    });
    lifecycleEvents = connectLifecycle(lifecycle);
    logger.log(logEvents.controllerStart(PRODUCT_VERSION));
    if (store.migration !== undefined) {
      logger.log(logEvents.storeMigration(store.migration.from, store.migration.to));
    }
    for (const badRecord of store.badRecords()) {
      logger.log(logEvents.badRecord(badRecord.kind, badRecord.key, badRecord.cause));
    }
    if (options.programs !== undefined) {
      hosts.startChecks();
    }
    if (!hadLocalHost && options.programs !== undefined) {
      const programs = options.programs;
      void examineEngines(programs).then((reports) => {
        for (const line of firstStartText(reports)) {
          logger.log(logEvents.machineEngines(line));
        }
      });
    }
    return success(controller);
  } catch (error) {
    logger.log(logEvents.controllerFatal(describeError(error)));
    if (openSettingsForCleanup !== undefined) {
      openSettingsForCleanup.close();
    }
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
