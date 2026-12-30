import { Bug } from "../../shared/bug";
import type { ForwardTable } from "../../shared/forward-channel";
import { LINK_CATALOG } from "../../shared/link/catalog";
import type { LinkHandlers } from "../../shared/link/session";
import { failure, type Outcome } from "../../shared/outcome";
import { type DeviceOpener, handleDeviceOpen } from "./forward";

export type SupervisorRequestHandler = (
  workspaceId: string,
  method: string,
  params: unknown,
) => Promise<Outcome<unknown, string>>;

const NOT_AVAILABLE_TEXT = "This operation is not available.";

export const notAvailable: SupervisorRequestHandler = async () =>
  failure("not_ready", NOT_AVAILABLE_TEXT);

export function supervisorHandlers(
  workspaceId: string,
  handle: SupervisorRequestHandler,
  forwards: ForwardTable,
): LinkHandlers {
  const opener: DeviceOpener = async (port) =>
    failure("no_device", `No device is shared on port ${port}.`);
  const handlers: LinkHandlers = {
    "device.open": (params) => handleDeviceOpen(forwards, opener, params),
  };
  for (const [method, entry] of Object.entries(LINK_CATALOG)) {
    if (method.startsWith("agent.") && entry.sender === "supervisor") {
      handlers[method] = (params) => handle(workspaceId, method, params);
    }
  }
  return handlers;
}

const registered = new WeakMap<object, Map<string, SupervisorRequestHandler>>();

export function registerSupervisorRequests(
  controller: object,
  prefix: string,
  handler: SupervisorRequestHandler,
): void {
  let handlers = registered.get(controller);
  if (handlers === undefined) {
    handlers = new Map<string, SupervisorRequestHandler>();
    registered.set(controller, handlers);
  }
  if (handlers.has(prefix)) {
    throw new Bug(`the supervisor request prefix ${prefix} is already registered`);
  }
  handlers.set(prefix, handler);
}

export function requestHandlerOf(controller: object): SupervisorRequestHandler {
  return async (workspaceId, method, params) => {
    const handlers = registered.get(controller);
    if (handlers === undefined) {
      return notAvailable(workspaceId, method, params);
    }
    let selectedPrefix: string | undefined;
    let selectedHandler: SupervisorRequestHandler | undefined;
    for (const [prefix, handler] of handlers) {
      if (!method.startsWith(prefix)) {
        continue;
      }
      if (selectedPrefix === undefined || prefix.length > selectedPrefix.length) {
        selectedPrefix = prefix;
        selectedHandler = handler;
      }
    }
    if (selectedHandler === undefined) {
      return notAvailable(workspaceId, method, params);
    }
    return selectedHandler(workspaceId, method, params);
  };
}
