import { assertNever } from "../../shared/bug";
import { type Outcome, success } from "../../shared/outcome";
import type { EngineAccess } from "../engine-results/engine";
import { quoteCommand } from "../transport/quote";
import { type GitRefusal, runGit } from "./run-git";

// GIT-17: the branches and tags of the origin, and no reference below refs/manamurl/.
export const REPOSITORY_REFERENCES: readonly string[] = [
  "+refs/heads/*:refs/heads/*",
  "+refs/tags/*:refs/tags/*",
];

export type EnginePushInput = {
  mirror: string;
  container: string;
  directory: string;
  references: readonly string[];
  prune: boolean;
};

function escapeExtText(text: string): string {
  return text.replaceAll("%", "%%").replaceAll(" ", "% ");
}

function escapeExtWithPlaceholder(text: string): string {
  return text.split("%S").map(escapeExtText).join("%S");
}

function extAddress(engine: EngineAccess, input: EnginePushInput): string {
  switch (engine.route.kind) {
    case "local": {
      const words = [engine.program, "exec", "-i", input.container, "%S", input.directory].map(
        (word) => (word === "%S" ? "%S" : escapeExtText(word)),
      );
      return `ext::${words.join(" ")}`;
    }
    case "shell": {
      const remoteCommand = quoteCommand([engine.program, "exec", "-i", input.container]);
      const lastWord = `${remoteCommand} %S ${quoteCommand([input.directory])}`;
      const words = [...engine.route.prefix.map(escapeExtText), escapeExtWithPlaceholder(lastWord)];
      return `ext::${words.join(" ")}`;
    }
    case "ssh":
      // M3-S13-T02b sends this route through ssh. Until then git fails and no program starts.
      return "ext::false";
    default:
      return assertNever(engine.route);
  }
}

function parseRefListing(output: Uint8Array): Map<string, string> {
  const refs = new Map<string, string>();
  const text = new TextDecoder().decode(output);
  for (const line of text.split("\n")) {
    if (line === "") {
      continue;
    }
    const tab = line.indexOf("\t");
    if (tab < 0) {
      continue;
    }
    const objectName = line.slice(0, tab);
    const name = line.slice(tab + 1);
    if (objectName !== "" && name !== "") {
      refs.set(name, objectName);
    }
  }
  return refs;
}

function wildcardPart(pattern: string, name: string): string | undefined {
  const star = pattern.indexOf("*");
  if (star < 0) {
    return name === pattern ? "" : undefined;
  }
  const prefix = pattern.slice(0, star);
  const suffix = pattern.slice(star + 1);
  if (!name.startsWith(prefix) || !name.endsWith(suffix)) {
    return undefined;
  }
  if (name.length < prefix.length + suffix.length) {
    return undefined;
  }
  return name.slice(prefix.length, name.length - suffix.length);
}

function expandPattern(pattern: string, wildcard: string): string {
  const star = pattern.indexOf("*");
  if (star < 0) {
    return pattern;
  }
  return `${pattern.slice(0, star)}${wildcard}${pattern.slice(star + 1)}`;
}

function parseReference(reference: string): { left: string; right: string } | undefined {
  const raw = reference.startsWith("+") ? reference.slice(1) : reference;
  const colon = raw.indexOf(":");
  if (colon <= 0 || colon === raw.length - 1) {
    return undefined;
  }
  return { left: raw.slice(0, colon), right: raw.slice(colon + 1) };
}

function referencesMatch(
  mirrorRefs: ReadonlyMap<string, string>,
  targetRefs: ReadonlyMap<string, string>,
  references: readonly string[],
  prune: boolean,
): boolean {
  const expectedTargetNames = new Set<string>();
  for (const reference of references) {
    const parsed = parseReference(reference);
    if (parsed === undefined) {
      return false;
    }
    if (!parsed.left.includes("*")) {
      if (/^[0-9a-f]{40}$/.test(parsed.left)) {
        expectedTargetNames.add(parsed.right);
        if (targetRefs.get(parsed.right) !== parsed.left) {
          return false;
        }
        continue;
      }
      const objectName = mirrorRefs.get(parsed.left);
      if (objectName === undefined) {
        return false;
      }
      expectedTargetNames.add(parsed.right);
      if (targetRefs.get(parsed.right) !== objectName) {
        return false;
      }
      continue;
    }
    for (const [name, objectName] of mirrorRefs) {
      const wildcard = wildcardPart(parsed.left, name);
      if (wildcard === undefined) {
        continue;
      }
      const targetName = expandPattern(parsed.right, wildcard);
      expectedTargetNames.add(targetName);
      if (targetRefs.get(targetName) !== objectName) {
        return false;
      }
    }
  }
  if (prune) {
    for (const name of targetRefs.keys()) {
      const matchesRight = references.some((reference) => {
        const parsed = parseReference(reference);
        return parsed !== undefined && wildcardPart(parsed.right, name) !== undefined;
      });
      if (matchesRight && !expectedTargetNames.has(name)) {
        return false;
      }
    }
  }
  return true;
}

async function examinePush(
  engine: EngineAccess,
  input: EnginePushInput,
  address: string,
): Promise<boolean> {
  const mirrorRead = await runGit(engine.clock, {
    directory: input.mirror,
    args: ["for-each-ref", "--format=%(objectname)%09%(refname)"],
  });
  if (mirrorRead.kind !== "success") {
    return false;
  }
  const ext = inputExtEnv(engine);
  const targetRead = await runGit(engine.clock, {
    args: ["ls-remote", "--refs", address],
    ext,
  });
  if (targetRead.kind !== "success") {
    return false;
  }
  return referencesMatch(
    parseRefListing(mirrorRead.value.stdout),
    parseRefListing(targetRead.value.stdout),
    input.references,
    input.prune,
  );
}

function inputExtEnv(engine: EngineAccess): { env?: Readonly<Record<string, string>> } {
  return engine.route.env === undefined ? {} : { env: engine.route.env };
}

export async function enginePush(
  engine: EngineAccess,
  input: EnginePushInput,
): Promise<Outcome<true, GitRefusal>> {
  const address = extAddress(engine, input);
  const pushed = await runGit(engine.clock, {
    directory: input.mirror,
    args: ["push", "--quiet", ...(input.prune ? ["--prune"] : []), address, ...input.references],
    transfer: true,
    ext: inputExtEnv(engine),
  });
  switch (pushed.kind) {
    case "success":
      return success(true);
    case "failure":
      return pushed;
    case "unknown": {
      const verified = await examinePush(engine, input, address);
      return verified ? success(true) : pushed;
    }
    default:
      return assertNever(pushed);
  }
}
