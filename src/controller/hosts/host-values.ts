import { failure, type Outcome, success } from "../../shared/outcome";
import type { HostRecord } from "../../shared/records/hosts";
import { HostName } from "../../shared/records/identifiers";

export type NewHost = {
  target: string;
  name?: string;
  port?: number;
  identityFile?: string;
  engine?: "podman" | "docker";
  logins?: boolean;
};

export type HostChange = {
  name?: string;
  engine?: "podman" | "docker";
  logins?: boolean;
  maxWorkspaces?: number;
};

export type HostRefusal =
  | "port_not_valid"
  | "identity_file_not_readable"
  | "name_not_valid"
  | "name_in_use"
  | "target_in_use"
  | "target_not_valid"
  | "host_in_use"
  | "maximum_not_valid";

const MAXIMUM_NAME_LENGTH = 100; // HST-4, HostName

function sameName(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function truncate(value: string, maximum: number): string {
  return [...value].slice(0, maximum).join("");
}

function generatedBaseName(target: string): string {
  const afterLastAt = target.slice(target.lastIndexOf("@") + 1);
  const stops = [
    afterLastAt.indexOf("."),
    afterLastAt.indexOf(":"),
    afterLastAt.indexOf("%"),
  ].filter((index) => index >= 0);
  const end = stops.length === 0 ? afterLastAt.length : Math.min(...stops);
  return truncate(afterLastAt.slice(0, end), MAXIMUM_NAME_LENGTH);
}

function nameIsUsed(name: string, others: readonly HostRecord[], exceptId?: string): boolean {
  return others.some((other) => other.id !== exceptId && sameName(other.name, name));
}

function findOtherByName(
  name: string,
  others: readonly HostRecord[],
  exceptId?: string,
): HostRecord | undefined {
  return others.find((other) => other.id !== exceptId && sameName(other.name, name));
}

function validPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

function validMaximum(maximum: number): boolean {
  return Number.isInteger(maximum) && maximum >= 1 && maximum <= 100;
}

function nameNotValidMessage(name: string): string {
  return `the name "${name}" is not a valid host name (1 to 100 characters without control characters)`;
}

type NameCheck =
  | { readonly ok: true; readonly name: string }
  | { readonly ok: false; readonly reason: HostRefusal; readonly message: string };

function checkProvidedName(
  name: string,
  others: readonly HostRecord[],
  exceptId?: string,
): NameCheck {
  if (!HostName.safeParse(name).success) {
    return { ok: false, reason: "name_not_valid", message: nameNotValidMessage(name) };
  }
  const other = findOtherByName(name, others, exceptId);
  if (other !== undefined) {
    return {
      ok: false,
      reason: "name_in_use",
      message: `the name "${name}" is in use by host "${other.name}"`,
    };
  }
  return { ok: true, name };
}

export function checkNewHost(
  input: NewHost,
  others: readonly HostRecord[],
  canRead: (path: string) => boolean,
): Outcome<
  { name: string; ssh: { target: string; port?: number; identityFile?: string } },
  HostRefusal
> {
  if (input.target.length === 0 || input.target.startsWith("-")) {
    return failure(
      "target_not_valid",
      `the target "${input.target}" is not valid: it must be nonempty and must not start with a hyphen`,
    );
  }

  if (input.port !== undefined && !validPort(input.port)) {
    return failure("port_not_valid", `the port ${input.port} is not an integer from 1 to 65535`);
  }

  if (input.identityFile !== undefined && !canRead(input.identityFile)) {
    return failure(
      "identity_file_not_readable",
      `the identity file "${input.identityFile}" cannot be read`,
    );
  }

  let name: string;
  if (input.name !== undefined) {
    const checked = checkProvidedName(input.name, others);
    if (!checked.ok) {
      return failure(checked.reason, checked.message);
    }
    name = checked.name;
  } else {
    const base = generatedBaseName(input.target);
    let candidate = base;
    let suffix = 2;
    while (nameIsUsed(candidate, others)) {
      const ending = `-${suffix}`;
      const room = Math.max(0, MAXIMUM_NAME_LENGTH - [...ending].length);
      candidate = `${truncate(base, room)}${ending}`;
      suffix += 1;
    }
    if (!HostName.safeParse(candidate).success) {
      return failure("name_not_valid", nameNotValidMessage(candidate));
    }
    name = candidate;
  }

  const port = input.port ?? 22;
  const duplicate = others.find(
    (other) => other.ssh?.target === input.target && (other.ssh.port ?? 22) === port,
  );
  if (duplicate !== undefined) {
    return failure(
      "target_in_use",
      `the target "${input.target}" with port ${port} is in use by host "${duplicate.name}"`,
    );
  }

  const ssh: { target: string; port?: number; identityFile?: string } = {
    target: input.target,
  };
  if (input.port !== undefined) {
    ssh.port = input.port;
  }
  if (input.identityFile !== undefined) {
    ssh.identityFile = input.identityFile;
  }

  return success({ name, ssh });
}

export function checkHostChange(
  host: HostRecord,
  change: HostChange,
  others: readonly HostRecord[],
  workspaceCount: number,
): Outcome<HostRecord, HostRefusal> {
  let newName: string | undefined;
  if (change.name !== undefined) {
    const checked = checkProvidedName(change.name, others, host.id);
    if (!checked.ok) {
      return failure(checked.reason, checked.message);
    }
    newName = checked.name;
  }

  if (change.maxWorkspaces !== undefined && !validMaximum(change.maxWorkspaces)) {
    return failure(
      "maximum_not_valid",
      `the maximum ${change.maxWorkspaces} is not an integer from 1 to 100`,
    );
  }

  let newEngine: "podman" | "docker" | undefined;
  if (change.engine !== undefined && change.engine !== host.engine) {
    if (workspaceCount > 0) {
      const count = workspaceCount === 1 ? "workspace" : "workspaces";
      return failure(
        "host_in_use",
        `the engine "${change.engine}" cannot change while host "${host.name}" has ${workspaceCount} ${count}`,
      );
    }
    newEngine = change.engine;
  }

  let next: HostRecord = { ...host };
  if (newName !== undefined) {
    next = { ...next, name: newName };
  }
  if (change.logins !== undefined) {
    next = { ...next, logins: change.logins };
  }
  if (change.maxWorkspaces !== undefined) {
    next = { ...next, maxWorkspaces: change.maxWorkspaces };
  }
  if (newEngine !== undefined) {
    const { mark, ...rest } = next;
    next = mark === undefined ? { ...next, engine: newEngine } : { ...rest, engine: newEngine };
  }

  return success(next);
}
