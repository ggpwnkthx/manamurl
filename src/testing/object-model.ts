import { addressAt } from "../controller/network-access/workspace-network";
import { ABSENT, failure, found, type Outcome, success } from "../shared/outcome";
import type { RecordedCall } from "./recording-engine";

export type ModelObject = {
  kind: "container" | "volume" | "network";
  name: string;
  id: string;
  labels: Record<string, string>;
  image?: string;
  running?: boolean;
  args: string[];
  networks?: Record<string, string>;
};

export type ObjectModel = {
  objects: ModelObject[];
  answer(call: RecordedCall): Outcome<unknown, string>;
  fault(match: string, result: Outcome<never, string>, times?: number, effect?: boolean): void;
};

type Fault = {
  match: string;
  result: Outcome<never, string>;
  remaining: number;
  effect: boolean;
};

const VALUE_OPTIONS = new Set([
  "--name",
  "--label",
  "--user",
  "--cap-drop",
  "--security-opt",
  "--network",
  "--env",
  "--ip",
  "--volume",
  "--tmpfs",
  "--pids-limit",
  "--memory",
  "--cpus",
]);

function callText(call: RecordedCall): string {
  if (call.method === "inspect") {
    return ["inspect", ...call.args].join(" ");
  }
  return call.args.join(" ");
}

function addLabel(labels: Record<string, string>, pair: string): void {
  const equals = pair.indexOf("=");
  if (equals === -1) {
    labels[pair] = "";
    return;
  }
  labels[pair.slice(0, equals)] = pair.slice(equals + 1);
}

function labelsFromArgs(args: readonly string[]): Record<string, string> {
  const labels: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] !== "--label") {
      continue;
    }
    const pair = args[index + 1];
    if (pair !== undefined) {
      addLabel(labels, pair);
      index += 1;
    }
  }
  return labels;
}

function envFromArgs(args: readonly string[]): string[] {
  const env: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] !== "--env") {
      continue;
    }
    const pair = args[index + 1];
    if (pair !== undefined) {
      env.push(pair);
      index += 1;
    }
  }
  return env;
}

function lastWord(args: readonly string[]): string | undefined {
  return args[args.length - 1];
}

function optionValue(args: readonly string[], option: string): string | undefined {
  const index = args.indexOf(option);
  if (index === -1) {
    return undefined;
  }
  return args[index + 1];
}

export function makeObjectModel(): ObjectModel {
  const objects: ModelObject[] = [];
  const faults: Fault[] = [];
  let nextId = 1;

  function makeId(prefix: string): string {
    const id = `${prefix}-${nextId}`;
    nextId += 1;
    return id;
  }

  function findContainer(name: string): ModelObject | undefined {
    return objects.find((object) => object.kind === "container" && object.name === name);
  }

  function findVolume(name: string): ModelObject | undefined {
    return objects.find((object) => object.kind === "volume" && object.name === name);
  }

  function findNetwork(name: string): ModelObject | undefined {
    return objects.find((object) => object.kind === "network" && object.name === name);
  }

  function allocateAddress(network: ModelObject): string | undefined {
    const subnet = optionValue(network.args, "--subnet");
    if (subnet === undefined) {
      return undefined;
    }
    const used = new Set<string>();
    for (const object of objects) {
      if (object.kind !== "container" || object.networks === undefined) {
        continue;
      }
      const address = object.networks[network.name];
      if (address !== undefined) {
        used.add(address);
      }
    }
    for (let offset = 2; offset <= 14; offset += 1) {
      const address = addressAt(subnet, offset);
      if (!used.has(address)) {
        return address;
      }
    }
    return undefined;
  }

  function removeObject(target: ModelObject): void {
    const index = objects.indexOf(target);
    if (index !== -1) {
      objects.splice(index, 1);
    }
  }

  function createContainer(args: readonly string[]): Outcome<unknown, string> {
    let name: string | undefined;
    let image: string | undefined;
    let explicitIp: string | undefined;
    const labels: Record<string, string> = {};
    const networkNames: string[] = [];
    let index = 1;
    while (index < args.length) {
      const token = args[index];
      if (token === undefined) {
        break;
      }
      if (token === "--network") {
        const network = args[index + 1];
        if (network !== undefined) {
          networkNames.push(network);
        }
        index += 2;
        continue;
      }
      if (token === "--ip") {
        explicitIp = args[index + 1] ?? explicitIp;
        index += 2;
        continue;
      }
      if (token === "--name") {
        name = args[index + 1] ?? name;
        index += 2;
        continue;
      }
      if (token === "--label") {
        const pair = args[index + 1];
        if (pair !== undefined) {
          addLabel(labels, pair);
        }
        index += 2;
        continue;
      }
      if (VALUE_OPTIONS.has(token)) {
        index += 2;
        continue;
      }
      if (token === "--read-only" || token === "--interactive") {
        index += 1;
        continue;
      }
      if (token.startsWith("--")) {
        index += 1;
        continue;
      }
      image = token;
      break;
    }
    if (name === undefined) {
      return failure("refused", "the create command has no name");
    }
    if (findContainer(name) !== undefined) {
      return failure("name_in_use", `${name}: a container with this name is in use`);
    }
    const container: ModelObject = {
      kind: "container",
      name,
      id: makeId("container"),
      labels,
      running: false,
      args: [...args],
    };
    if (image !== undefined) {
      container.image = image;
    }
    let pendingIp = explicitIp;
    for (const networkName of networkNames) {
      const network = findNetwork(networkName);
      if (network === undefined) {
        continue;
      }
      const address = pendingIp ?? allocateAddress(network);
      pendingIp = undefined;
      if (address === undefined) {
        continue;
      }
      container.networks = { ...(container.networks ?? {}), [network.name]: address };
    }
    objects.push(container);
    return success({ stdout: container.id, stderr: "" });
  }

  function createNetwork(args: readonly string[]): Outcome<unknown, string> {
    const labels = labelsFromArgs(args);
    let name: string | undefined;
    let index = 2;
    while (index < args.length) {
      const token = args[index];
      if (token === undefined) {
        break;
      }
      if (
        token === "--driver" ||
        token === "--subnet" ||
        token === "--label" ||
        token === "--opt"
      ) {
        index += 2;
        continue;
      }
      if (token.startsWith("--")) {
        index += 1;
        continue;
      }
      name = token;
      index += 1;
    }
    if (name === undefined) {
      return failure("refused", "the network create command has no name");
    }
    if (findNetwork(name) !== undefined) {
      return failure("name_in_use", `${name}: a network with this name is in use`);
    }
    const network: ModelObject = {
      kind: "network",
      name,
      id: makeId("network"),
      labels,
      args: [...args],
    };
    objects.push(network);
    return success({ stdout: network.id, stderr: "" });
  }

  function listNetworks(args: readonly string[]): Outcome<unknown, string> {
    if (args[0] !== "network" || args[1] !== "ls") {
      return failure("refused", `the object model does not handle ${args.join(" ")}`);
    }
    const names = objects
      .filter((object) => object.kind === "network")
      .map((object) => object.name);
    const stdout = names.length === 0 ? "" : `${names.join("\n")}\n`;
    return success({ stdout, stderr: "" });
  }

  function removeNetwork(args: readonly string[]): Outcome<unknown, string> {
    const name = lastWord(args);
    if (name === undefined) {
      return failure("refused", "the network rm command has no name");
    }
    const network = findNetwork(name);
    if (network === undefined) {
      return failure("absent", `${name}: the engine has no such network`);
    }
    removeObject(network);
    for (const object of objects) {
      if (
        object.kind === "container" &&
        object.networks !== undefined &&
        network.name in object.networks
      ) {
        const remaining = { ...object.networks };
        delete remaining[network.name];
        object.networks = remaining;
      }
    }
    return success({ stdout: name, stderr: "" });
  }

  function connectNetwork(args: readonly string[]): Outcome<unknown, string> {
    let ip: string | undefined;
    const positional: string[] = [];
    let index = 2;
    while (index < args.length) {
      const token = args[index];
      if (token === undefined) {
        break;
      }
      if (token === "--ip") {
        ip = args[index + 1];
        index += 2;
        continue;
      }
      if (token.startsWith("--")) {
        index += 1;
        continue;
      }
      positional.push(token);
      index += 1;
    }
    const networkName = positional[0];
    const containerName = positional[1];
    if (networkName === undefined || containerName === undefined) {
      return failure("refused", "the network connect command has no network or container");
    }
    const network = findNetwork(networkName);
    if (network === undefined) {
      return failure("absent", `${networkName}: the engine has no such network`);
    }
    const container = findContainer(containerName);
    if (container === undefined) {
      return failure("absent", `${containerName}: the engine has no such container`);
    }
    const address = ip ?? allocateAddress(network);
    if (address === undefined) {
      return failure("refused", `${networkName}: the network has no free address`);
    }
    container.networks = { ...(container.networks ?? {}), [network.name]: address };
    return success({ stdout: container.id, stderr: "" });
  }

  function disconnectNetwork(args: readonly string[]): Outcome<unknown, string> {
    const positional: string[] = [];
    for (let index = 2; index < args.length; index += 1) {
      const token = args[index];
      if (token === undefined) {
        break;
      }
      if (token.startsWith("--")) {
        index += 1;
        continue;
      }
      positional.push(token);
    }
    const networkName = positional[0];
    const containerName = positional[1];
    if (networkName === undefined || containerName === undefined) {
      return failure("refused", "the network disconnect command has no network or container");
    }
    const network = findNetwork(networkName);
    if (network === undefined) {
      return failure("absent", `${networkName}: the engine has no such network`);
    }
    const container = findContainer(containerName);
    if (container === undefined) {
      return failure("absent", `${containerName}: the engine has no such container`);
    }
    if (container.networks !== undefined) {
      const remaining = { ...container.networks };
      delete remaining[network.name];
      container.networks = remaining;
    }
    return success({ stdout: container.id, stderr: "" });
  }

  function renameContainer(args: readonly string[]): Outcome<unknown, string> {
    const from = args[1];
    const to = args[2];
    if (from === undefined || to === undefined) {
      return failure("refused", "the rename command has no old or new name");
    }
    const container = findContainer(from);
    if (container === undefined) {
      return failure("absent", `${from}: the engine has no such container`);
    }
    const existing = findContainer(to);
    if (existing !== undefined && existing !== container) {
      return failure("name_in_use", `${to}: a container with this name is in use`);
    }
    container.name = to;
    return success({ stdout: to, stderr: "" });
  }

  function createVolume(args: readonly string[]): Outcome<unknown, string> {
    const labels = labelsFromArgs(args);
    let name: string | undefined;
    for (let index = 2; index < args.length; index += 1) {
      const token = args[index];
      if (token === undefined) {
        continue;
      }
      if (token === "--label") {
        index += 1;
        continue;
      }
      if (token.startsWith("--")) {
        continue;
      }
      name = token;
    }
    if (name === undefined) {
      return failure("refused", "the volume create command has no name");
    }
    if (findVolume(name) !== undefined) {
      return failure("name_in_use", `${name}: a volume with this name is in use`);
    }
    const volume: ModelObject = {
      kind: "volume",
      name,
      id: makeId("volume"),
      labels,
      args: [...args],
    };
    objects.push(volume);
    return success({ stdout: volume.id, stderr: "" });
  }

  function startContainer(args: readonly string[]): Outcome<unknown, string> {
    const name = lastWord(args);
    if (name === undefined) {
      return failure("refused", "the start command has no name");
    }
    const container = findContainer(name);
    if (container === undefined) {
      return failure("absent", `${name}: the engine has no such container`);
    }
    container.running = true;
    return success({ stdout: name, stderr: "" });
  }

  function stopContainer(args: readonly string[]): Outcome<unknown, string> {
    const name = lastWord(args);
    if (name === undefined) {
      return failure("refused", "the stop command has no name");
    }
    const container = findContainer(name);
    if (container === undefined) {
      return failure("absent", `${name}: the engine has no such container`);
    }
    container.running = false;
    return success({ stdout: name, stderr: "" });
  }

  function removeContainer(args: readonly string[]): Outcome<unknown, string> {
    const name = lastWord(args);
    if (name === undefined) {
      return failure("refused", "the rm command has no name");
    }
    const container = findContainer(name);
    if (container === undefined) {
      return failure("absent", `${name}: the engine has no such container`);
    }
    removeObject(container);
    return success({ stdout: name, stderr: "" });
  }

  function removeVolume(args: readonly string[]): Outcome<unknown, string> {
    const name = lastWord(args);
    if (name === undefined) {
      return failure("refused", "the volume rm command has no name");
    }
    const volume = findVolume(name);
    if (volume === undefined) {
      return failure("absent", `${name}: the engine has no such volume`);
    }
    removeObject(volume);
    return success({ stdout: name, stderr: "" });
  }

  function inspectObject(
    kind: string | undefined,
    name: string | undefined,
  ): Outcome<unknown, string> {
    if (kind === "container" && name !== undefined) {
      const container = findContainer(name);
      if (container === undefined) {
        return success(ABSENT);
      }
      const networks: Record<string, { IPAddress: string }> = {};
      for (const [name, address] of Object.entries(container.networks ?? {})) {
        networks[name] = { IPAddress: address };
      }
      return success(
        found({
          Id: container.id,
          Name: container.name,
          State: { Running: container.running === true },
          Config: {
            Image: container.image ?? "",
            Labels: { ...container.labels },
            Env: envFromArgs(container.args),
          },
          NetworkSettings: { Networks: networks },
        }),
      );
    }
    if (kind === "volume" && name !== undefined) {
      const volume = findVolume(name);
      if (volume === undefined) {
        return success(ABSENT);
      }
      return success(found({ Name: volume.name, Labels: { ...volume.labels } }));
    }
    if (kind === "network" && name !== undefined) {
      const network = findNetwork(name);
      if (network === undefined) {
        return success(ABSENT);
      }
      const subnet = optionValue(network.args, "--subnet");
      const driver = optionValue(network.args, "--driver") ?? "bridge";
      return success(
        found({
          name: network.name,
          id: network.id,
          driver,
          subnets: subnet === undefined ? [] : [{ subnet }],
          internal: network.args.includes("--internal"),
          dns_enabled: !network.args.includes("--disable-dns"),
          labels: { ...network.labels },
        }),
      );
    }
    return success(ABSENT);
  }

  function listVolumeUsers(args: readonly string[]): Outcome<unknown, string> {
    const filterIndex = args.indexOf("--filter");
    const filter = filterIndex === -1 ? undefined : args[filterIndex + 1];
    if (args[0] !== "ps" || filter === undefined || !filter.startsWith("volume=")) {
      return failure("refused", `the object model does not handle ${args.join(" ")}`);
    }
    const volumeName = filter.slice("volume=".length);
    const names: string[] = [];
    for (const object of objects) {
      if (object.kind !== "container") {
        continue;
      }
      let usesVolume = false;
      for (let index = 0; index < object.args.length; index += 1) {
        if (object.args[index] !== "--volume") {
          continue;
        }
        const mount = object.args[index + 1];
        if (mount !== undefined && mount.split(":")[0] === volumeName) {
          usesVolume = true;
          break;
        }
      }
      if (usesVolume) {
        names.push(object.name);
      }
    }
    const stdout = names.length === 0 ? "" : `${names.join("\n")}\n`;
    return success({ stdout, stderr: "" });
  }

  function runExec(args: readonly string[]): Outcome<unknown, string> {
    const containerName = args[1];
    const checkIndex = args.indexOf("gate-check");
    const address = checkIndex === -1 ? undefined : args[checkIndex + 1];
    if (args[0] !== "exec" || address === undefined) {
      return failure("refused", `the object model does not handle run ${args.join(" ")}`);
    }
    const container = containerName === undefined ? undefined : findContainer(containerName);
    const ok =
      container !== undefined &&
      container.running === true &&
      Object.values(container.networks ?? {}).includes(address);
    return success({
      exitCode: ok ? 0 : 1,
      stdout: ok ? "answers" : "no answer",
      stderr: "",
    });
  }

  function applyCall(call: RecordedCall): Outcome<unknown, string> {
    if (call.method === "inspect") {
      return inspectObject(call.args[0], call.args[1]);
    }
    if (call.method === "read") {
      if (call.args[0] === "network") {
        return listNetworks(call.args);
      }
      return listVolumeUsers(call.args);
    }
    if (call.method === "run") {
      return runExec(call.args);
    }
    if (call.method !== "change") {
      return failure("refused", `the object model does not handle ${call.method}`);
    }
    const command = call.args[0];
    if (command === "create") {
      return createContainer(call.args);
    }
    if (command === "start") {
      return startContainer(call.args);
    }
    if (command === "stop") {
      return stopContainer(call.args);
    }
    if (command === "rm") {
      return removeContainer(call.args);
    }
    if (command === "rename") {
      return renameContainer(call.args);
    }
    if (command === "volume" && call.args[1] === "create") {
      return createVolume(call.args);
    }
    if (command === "volume" && call.args[1] === "rm") {
      return removeVolume(call.args);
    }
    if (command === "network" && call.args[1] === "create") {
      return createNetwork(call.args);
    }
    if (command === "network" && call.args[1] === "rm") {
      return removeNetwork(call.args);
    }
    if (command === "network" && call.args[1] === "connect") {
      return connectNetwork(call.args);
    }
    if (command === "network" && call.args[1] === "disconnect") {
      return disconnectNetwork(call.args);
    }
    return failure("refused", `the object model does not handle ${callText(call)}`);
  }

  function answer(call: RecordedCall): Outcome<unknown, string> {
    const text = callText(call);
    for (const fault of faults) {
      if (fault.remaining > 0 && text.includes(fault.match)) {
        fault.remaining -= 1;
        if (fault.effect) {
          applyCall(call);
        }
        return fault.result;
      }
    }
    return applyCall(call);
  }

  function fault(match: string, result: Outcome<never, string>, times = 1, effect = false): void {
    faults.push({ match, result, remaining: times, effect });
  }

  return { objects, answer, fault };
}
