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
};

export type ObjectModel = {
  objects: ModelObject[];
  answer(call: RecordedCall): Outcome<unknown, string>;
  fault(match: string, result: Outcome<never, string>, times?: number): void;
};

type Fault = {
  match: string;
  result: Outcome<never, string>;
  remaining: number;
};

const VALUE_OPTIONS = new Set([
  "--name",
  "--label",
  "--user",
  "--cap-drop",
  "--security-opt",
  "--network",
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

function lastWord(args: readonly string[]): string | undefined {
  return args[args.length - 1];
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

  function removeObject(target: ModelObject): void {
    const index = objects.indexOf(target);
    if (index !== -1) {
      objects.splice(index, 1);
    }
  }

  function createContainer(args: readonly string[]): Outcome<unknown, string> {
    let name: string | undefined;
    let image: string | undefined;
    const labels: Record<string, string> = {};
    let index = 1;
    while (index < args.length) {
      const token = args[index];
      if (token === undefined) {
        break;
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
    objects.push(container);
    return success({ stdout: container.id, stderr: "" });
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
      return success(
        found({
          Id: container.id,
          Name: container.name,
          State: { Running: container.running === true },
          Config: {
            Image: container.image ?? "",
            Labels: { ...container.labels },
          },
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

  function answer(call: RecordedCall): Outcome<unknown, string> {
    const text = callText(call);
    for (const fault of faults) {
      if (fault.remaining > 0 && text.includes(fault.match)) {
        fault.remaining -= 1;
        return fault.result;
      }
    }
    if (call.method === "inspect") {
      return inspectObject(call.args[0], call.args[1]);
    }
    if (call.method === "read") {
      return listVolumeUsers(call.args);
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
    if (command === "volume" && call.args[1] === "create") {
      return createVolume(call.args);
    }
    if (command === "volume" && call.args[1] === "rm") {
      return removeVolume(call.args);
    }
    return failure("refused", `the object model does not handle ${text}`);
  }

  function fault(match: string, result: Outcome<never, string>, times = 1): void {
    faults.push({ match, result, remaining: times });
  }

  return { objects, answer, fault };
}
