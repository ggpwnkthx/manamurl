import { assertNever } from "../../shared/bug";
import type { Clock } from "../../shared/clock";
import type { IdSource } from "../../shared/id-source";
import { failure, type Outcome, success } from "../../shared/outcome";
import { hostKind } from "../../shared/records/hosts";
import { workspaceKind } from "../../shared/records/projects";
import type { Controller } from "../components/start-controller";
import { hostEngineFacts, openHostEngine } from "../containers/host-engine";
import { workspaceNames } from "../data-model/object-names";
import type { Refresher } from "../git-flow/refresh";
import type { HostService, HostServiceDeps } from "../hosts/host-service";
import type { ImageBuilder } from "../images/image-builder";
import type { ProductBuild } from "../images/product-build";
import type { ProjectRecords } from "../projects/project-records";
import type { SettingsState } from "../settings/settings-file";
import { ownIdentity } from "../store/controller-identity";
import type { ByteProcess } from "../transport/host-command";
import { requestHandlerOf } from "../transport/supervisor-requests";
import type { AgentCommands } from "./agent-start";
import type { LifecycleDeps, LifecycleHost } from "./start";
import { productImages } from "./start-images";
import { makeStartSteps } from "./start-steps";
import { WorkspaceLinks } from "./workspace-links";
import { WorkspaceLocks } from "./workspace-lock";

export type OpenLink = (workspaceId: string) => Outcome<ByteProcess>;

export type LifecycleParts = {
  clock: Clock;
  ids: IdSource;
  hosts: HostService;
  projects: ProjectRecords;
  refresher: Refresher;
  builder: ImageBuilder;
  images(host: LifecycleHost): Promise<Outcome<ProductBuild, string>>;
  accessOf: HostServiceDeps["accessOf"];
  agent: AgentCommands;
  settings(): SettingsState;
  openLink?: OpenLink;
};

function hostNotOnline(): Outcome<never, "host_not_online"> {
  return failure("host_not_online", "The host is not online.");
}

export function openLifecycle(controller: Controller, parts: LifecycleParts): LifecycleDeps {
  const hostOf = (hostId: string): Outcome<LifecycleHost, string> => {
    const storedHost = controller.store.get(hostKind, [hostId]);
    if (!storedHost.found) {
      return hostNotOnline();
    }
    const host = storedHost.item;
    const status = parts.hosts.status(hostId);
    if (status.state !== "online" || status.facts === undefined) {
      return hostNotOnline();
    }
    const accessResult = parts.accessOf(host);
    switch (accessResult.kind) {
      case "failure":
      case "unknown":
        return hostNotOnline();
      case "success":
        break;
      default:
        return assertNever(accessResult);
    }
    const engineKind = host.engine ?? status.facts.engine.kind;
    const access = accessResult.value.programs[engineKind];
    const engineFacts = hostEngineFacts(status.facts.engine, status.facts.system);
    switch (engineFacts.kind) {
      case "failure":
      case "unknown":
        return hostNotOnline();
      case "success":
        break;
      default:
        return assertNever(engineFacts);
    }
    const engine = openHostEngine(access, engineFacts.value);
    return success({
      host,
      access,
      engine,
      status: () => parts.hosts.status(hostId),
    });
  };

  const defaultOpen = (workspaceId: string): Outcome<ByteProcess> => {
    const stored = controller.store.get(workspaceKind, [workspaceId]);
    if (!stored.found) {
      return failure("absent", `There is no workspace ${workspaceId}.`);
    }
    const hostResult = hostOf(stored.item.hostId);
    switch (hostResult.kind) {
      case "failure":
        return failure(hostResult.reason, hostResult.message, hostResult.externalText);
      case "unknown":
        return failure(hostResult.cause, hostResult.message, hostResult.externalText);
      case "success":
        break;
      default:
        return assertNever(hostResult);
    }
    const names = workspaceNames(workspaceId);
    return success(
      hostResult.value.engine.openStream([
        "exec",
        "-i",
        names.main,
        "/opt/manamurl/bin/manamurl",
        "connect",
      ]),
    );
  };
  const links = new WorkspaceLinks({
    clock: parts.clock,
    controllerId: ownIdentity(controller.store).controllerId,
    handle: requestHandlerOf(controller),
    open: parts.openLink ?? defaultOpen,
  });

  return {
    store: controller.store,
    clock: parts.clock,
    ids: parts.ids,
    logger: controller.logger,
    problems: controller.problems,
    projects: parts.projects,
    refresher: parts.refresher,
    dirs: controller.directories,
    hostOf,
    steps: makeStartSteps(productImages(parts.builder, parts.images), parts.agent),
    links,
    locks: new WorkspaceLocks(),
    registry: controller.registry,
    settings: parts.settings,
  };
}
