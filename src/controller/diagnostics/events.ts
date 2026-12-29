import type { LogInput } from "../../shared/log/log-entry";

export const logEvents = {
  controllerStart(version: string): LogInput {
    return {
      level: "info",
      event: "controller.start",
      message: `Manamurl controller ${version} started.`,
    };
  },

  controllerEnd(version: string): LogInput {
    return {
      level: "info",
      event: "controller.end",
      message: `Manamurl controller ${version} stopped.`,
    };
  },

  storeMigration(from: number, to: number): LogInput {
    return {
      level: "info",
      event: "store.migration",
      message: `The store migrated from schema version ${from} to schema version ${to}.`,
      result: "success",
    };
  },

  workspaceState(workspace: string, from: string, to: string, cause?: string): LogInput {
    return {
      level: "info",
      event: "workspace.state",
      message: `The workspace ${workspace} changed from ${from} to ${to}.`,
      workspace,
      ...(cause === undefined ? {} : { cause }),
    };
  },

  hostState(host: string, from: string, to: string): LogInput {
    return {
      level: "info",
      event: "host.state",
      message: `The host ${host} changed from ${from} to ${to}.`,
      host,
    };
  },

  machineEngines(line: string): LogInput {
    return {
      level: "info",
      event: "machine.engines",
      message: line,
    };
  },

  linkOpen(workspace: string, reason: string): LogInput {
    return {
      level: "info",
      event: "link.open",
      message: `The link of workspace ${workspace} opened: ${reason}.`,
      workspace,
    };
  },

  linkClose(workspace: string, reason: string): LogInput {
    return {
      level: "info",
      event: "link.close",
      message: `The link of workspace ${workspace} closed: ${reason}.`,
      workspace,
    };
  },

  publication(workspace: string, branch: string, commit: string): LogInput {
    return {
      level: "info",
      event: "publication",
      message: `The workspace ${workspace} published branch ${branch} at commit ${commit}.`,
      workspace,
    };
  },

  secretTransfer(workspace: string, name: string): LogInput {
    return {
      level: "info",
      event: "secret.transfer",
      message: `The secret ${name} was transferred to workspace ${workspace}.`,
      workspace,
    };
  },

  permissionGranted(permission: string, by: string): LogInput {
    return {
      level: "info",
      event: "permission.granted",
      message: `The reserved permission ${permission} was granted by ${by}.`,
    };
  },

  engineFailure(
    host: string,
    command: string,
    result: "success" | "failure" | "not known",
    code: string,
    cause: string,
  ): LogInput {
    return {
      level: "warn",
      event: "engine.failure",
      message: `The engine command ${command} on host ${host} gave the result ${result}.`,
      host,
      result,
      code,
      cause,
    };
  },

  serverRefused(request: string, code: string, cause: string): LogInput {
    return {
      level: "warn",
      event: "server.refused",
      message: `The server refused request ${request} with code ${code}.`,
      request,
      code,
      cause,
    };
  },

  agentRefused(workspace: string, code: string, cause: string): LogInput {
    return {
      level: "warn",
      event: "agent.refused",
      message: `The agent request of workspace ${workspace} was refused with code ${code}.`,
      workspace,
      code,
      cause,
    };
  },

  auditFailed(workspace: string, checks: readonly string[], cause: string): LogInput {
    return {
      level: "error",
      event: "audit.failed",
      message: `The audit of workspace ${workspace} failed for checks ${checks.join(", ")}.`,
      workspace,
      code: "audit-failed",
      cause,
    };
  },

  storeWriteFailed(cause: string): LogInput {
    return {
      level: "error",
      event: "store.write_failed",
      message: "A write to the store failed.",
      code: "store-not-writable",
      cause,
    };
  },

  settingsNotCorrect(cause: string): LogInput {
    return {
      level: "warn",
      event: "settings.not_correct",
      message: "The global settings file is not correct.",
      code: "settings-not-valid",
      cause,
    };
  },

  badRecord(kind: string, id: string, cause: string): LogInput {
    return {
      level: "error",
      event: "store.bad_record",
      message: `The store record ${kind} ${id} is not readable.`,
      code: "internal-error",
      cause,
    };
  },

  errorOutsideRequest(task: string, request: string, cause: string): LogInput {
    return {
      level: "error",
      event: "error.outside_request",
      message: `An error occurred outside request ${request} in task ${task}.`,
      request,
      code: "internal-error",
      cause,
    };
  },

  controllerFatal(cause: string): LogInput {
    return {
      level: "error",
      event: "controller.fatal",
      message: "The controller ended because of an error.",
      code: "internal-error",
      cause,
    };
  },

  controllerFatalTold(time: string): LogInput {
    return {
      level: "info",
      event: "controller.fatal_told",
      message: `The next controller was told about the end because of an error at ${time}.`,
    };
  },
};
