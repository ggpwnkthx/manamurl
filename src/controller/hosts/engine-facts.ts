import { z } from "zod";
import { assertNever } from "../../shared/bug";
import { type Known, known, notKnown } from "../../shared/known";
import { CAUSE_TEXT, type Outcome, success, unknown } from "../../shared/outcome";
import type { EngineRefusal } from "../engine-results/classify";
import { type EngineAccess, parseJsonOutput, readEngine } from "../engine-results/engine";
import type { CommandOutput } from "../transport/host-command";

export const ENGINE_EXAMINATION_LIMIT_MS = 30000; // HST-20

export type EngineFacts = {
  kind: "podman" | "docker";
  version: Known<string>;
  rootless: Known<boolean>;
  userNamespace: Known<boolean>;
  seccomp: Known<boolean>;
  apparmor: Known<boolean>;
  selinux: Known<boolean>;
  volumeLocation: Known<string>;
  remoteClient: Known<boolean>;
};

const PODMAN_INFO_SCHEMA = z.object({
  version: z.unknown().optional(),
  host: z.unknown().optional(),
  store: z.unknown().optional(),
});

const DOCKER_INFO_SCHEMA = z.object({
  ServerVersion: z.unknown().optional(),
  SecurityOptions: z.unknown().optional(),
  DockerRootDir: z.unknown().optional(),
  ServerErrors: z.unknown().optional(),
});

type PodmanInfo = z.infer<typeof PODMAN_INFO_SCHEMA>;
type DockerInfo = z.infer<typeof DOCKER_INFO_SCHEMA>;

type Located = { readonly found: true; readonly value: unknown } | { readonly found: false };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function locate(root: unknown, path: readonly string[]): Located {
  let current = root;
  for (const key of path) {
    if (!isRecord(current) || !Object.hasOwn(current, key) || current[key] === undefined) {
      return { found: false };
    }
    current = current[key];
  }
  return { found: true, value: current };
}

function missing(field: string): Known<never> {
  return notKnown(`the engine did not give ${field}`);
}

function readString(
  root: unknown,
  path: readonly string[],
  field: string,
  at: number,
): Known<string> {
  const located = locate(root, path);
  if (!located.found || typeof located.value !== "string") {
    return missing(field);
  }
  return known(located.value, at);
}

function readBoolean(
  root: unknown,
  path: readonly string[],
  field: string,
  at: number,
): Known<boolean> {
  const located = locate(root, path);
  if (!located.found || typeof located.value !== "boolean") {
    return missing(field);
  }
  return known(located.value, at);
}

function readSecurityNames(root: unknown): Set<string> | undefined {
  const located = locate(root, ["SecurityOptions"]);
  if (!located.found || !Array.isArray(located.value)) {
    return undefined;
  }
  const names = new Set<string>();
  for (const entry of located.value) {
    if (typeof entry !== "string") {
      return undefined;
    }
    for (const part of entry.split(",")) {
      const equals = part.indexOf("=");
      if (equals < 0) {
        continue;
      }
      const key = part.slice(0, equals);
      const value = part.slice(equals + 1);
      if (key === "name" && value.length > 0) {
        names.add(value);
      }
    }
  }
  return names;
}

function podmanFacts(info: PodmanInfo, at: number): EngineFacts {
  const rootless = readBoolean(
    info,
    ["host", "security", "rootless"],
    "host.security.rootless",
    at,
  );
  return {
    kind: "podman",
    version: readString(info, ["version", "Version"], "version.Version", at),
    rootless,
    userNamespace: rootless.known ? known(rootless.value, at) : notKnown(rootless.cause),
    seccomp: readBoolean(
      info,
      ["host", "security", "seccompEnabled"],
      "host.security.seccompEnabled",
      at,
    ),
    apparmor: readBoolean(
      info,
      ["host", "security", "apparmorEnabled"],
      "host.security.apparmorEnabled",
      at,
    ),
    selinux: readBoolean(
      info,
      ["host", "security", "selinuxEnabled"],
      "host.security.selinuxEnabled",
      at,
    ),
    volumeLocation: readString(info, ["store", "volumePath"], "store.volumePath", at),
    remoteClient: readBoolean(info, ["host", "serviceIsRemote"], "host.serviceIsRemote", at),
  };
}

function dockerSecurityMissing(): Known<never> {
  return missing("SecurityOptions");
}

function dockerFacts(info: DockerInfo, at: number): EngineFacts {
  const names = readSecurityNames(info);
  const security = (name: string): Known<boolean> => {
    if (names === undefined) {
      return dockerSecurityMissing();
    }
    return known(names.has(name), at);
  };
  const userNamespace =
    names === undefined
      ? dockerSecurityMissing()
      : known(names.has("userns") || names.has("rootless"), at);
  return {
    kind: "docker",
    version: readString(info, ["ServerVersion"], "ServerVersion", at),
    rootless: security("rootless"),
    userNamespace,
    seccomp: security("seccomp"),
    apparmor: security("apparmor"),
    selinux: security("selinux"),
    volumeLocation: readString(info, ["DockerRootDir"], "DockerRootDir", at),
    remoteClient: missing("remoteClient"),
  };
}

function serverErrorText(info: DockerInfo): string | undefined {
  const located = locate(info, ["ServerErrors"]);
  if (!located.found || !Array.isArray(located.value) || located.value.length === 0) {
    return undefined;
  }
  return located.value
    .map((entry) => (typeof entry === "string" ? entry : JSON.stringify(entry)))
    .join("\n");
}

function readInfo<T>(output: CommandOutput, schema: z.ZodType<T>): Outcome<T, never> {
  return parseJsonOutput(output, schema);
}

export async function readEngineFacts(
  engine: EngineAccess,
): Promise<Outcome<EngineFacts, EngineRefusal>> {
  const result = await readEngine(engine, {
    args: ["info", "--format", "json"],
    timeLimitMs: ENGINE_EXAMINATION_LIMIT_MS,
  });
  switch (result.kind) {
    case "failure":
      return result;
    case "unknown":
      return result;
    case "success": {
      if (!result.value.found) {
        return unknown("bad_answer", CAUSE_TEXT.bad_answer);
      }
      const at = engine.clock.now();
      const output = result.value.item;
      if (engine.kind === "podman") {
        const parsed = readInfo(output, PODMAN_INFO_SCHEMA);
        switch (parsed.kind) {
          case "success":
            return success(podmanFacts(parsed.value, at));
          case "failure":
            return parsed;
          case "unknown":
            return parsed;
          default:
            return assertNever(parsed);
        }
      }
      const parsed = readInfo(output, DOCKER_INFO_SCHEMA);
      switch (parsed.kind) {
        case "success": {
          const errors = serverErrorText(parsed.value);
          if (errors !== undefined) {
            return unknown("no_engine_service", CAUSE_TEXT.no_engine_service, errors);
          }
          return success(dockerFacts(parsed.value, at));
        }
        case "failure":
          return parsed;
        case "unknown":
          return parsed;
        default:
          return assertNever(parsed);
      }
    }
    default:
      return assertNever(result);
  }
}
