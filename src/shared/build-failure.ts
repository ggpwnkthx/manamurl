import type { ImageType } from "./image-type";
import type { UnknownCause } from "./outcome";
import { outsideText, stripControlCharacters } from "./outside-text";

export type BuildCause =
  | "no_connection"
  | "certificate"
  | "refused"
  | "registry_sign_in"
  | "system_not_ubuntu"
  | "not_found"
  | "hash_not_correct"
  | "no_space"
  | "programs_absent"
  | "time_limit"
  | "not_known";

export type BuildReport = {
  type: ImageType;
  cause: BuildCause;
  lines: readonly string[];
};

export const LAST_OUTPUT_LINES = 40; // IMG-41

const CAUSES: readonly BuildCause[] = [
  "no_connection",
  "certificate",
  "refused",
  "registry_sign_in",
  "system_not_ubuntu",
  "not_found",
  "hash_not_correct",
  "no_space",
  "programs_absent",
  "time_limit",
  "not_known",
];

const CAUSE_TEXT: Record<BuildCause, { cause: string; nextStep: string }> = {
  no_connection: {
    cause: "No connection to a server",
    nextStep: "Examine the network of the host, or set `build.network` to `host`.",
  },
  certificate: {
    cause: "A certificate that the build does not trust",
    nextStep: "Set `build.caFile`.",
  },
  refused: {
    cause: "A server that refuses access",
    nextStep: "Sign in to the container registry on the host with the engine program.",
  },
  registry_sign_in: {
    cause: "A package registry that needs a sign-in",
    nextStep: "Set `build.registry` to a package registry without a sign-in.",
  },
  system_not_ubuntu: {
    cause: "An operating system image that is not Ubuntu",
    nextStep: "Set `baseImage` to an Ubuntu image, or use a custom image for the project.",
  },
  not_found: {
    cause: "A name or a version that the server does not have",
    nextStep: "Correct the image name or the version.",
  },
  hash_not_correct: {
    cause: "A hash or a signature that is not correct",
    nextStep: "Do not continue. Tell the owner of the server.",
  },
  no_space: {
    cause: "No free space on the host",
    nextStep: "Remove old images with `manamurl prune`.",
  },
  programs_absent: {
    cause: "A custom image that does not have the necessary programs",
    nextStep: "Use an image with `glibc`, and with `git`, `apt-get` or `dnf`.",
  },
  time_limit: {
    cause: "A time limit",
    nextStep: "Try again, or examine the speed of the network.",
  },
  not_known: {
    cause: "Not known",
    nextStep: "Read the last lines of the output.",
  },
};

function isBuildCause(word: string): word is BuildCause {
  return (CAUSES as readonly string[]).includes(word);
}

function findMarkedCause(output: string): BuildCause | undefined {
  for (const rawLine of output.split("\n")) {
    const line = rawLine.trim();
    const prefix = "manamurl-cause:";
    if (!line.startsWith(prefix)) {
      continue;
    }
    const word = line.slice(prefix.length).trim().split(/\s+/)[0] ?? "";
    if (isBuildCause(word)) {
      return word;
    }
  }
  return undefined;
}

function containsAny(text: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => text.includes(pattern));
}

export function findBuildCause(output: string, unknownCause: UnknownCause | undefined): BuildCause {
  const marked = findMarkedCause(output);
  if (marked !== undefined) {
    return marked;
  }
  if (unknownCause === "timeout") {
    return "time_limit";
  }
  const text = output.toLowerCase();
  if (containsAny(text, ["no space left on device"])) {
    return "no_space";
  }
  if (
    containsAny(text, [
      "certificate verify failed",
      "certificate problem",
      "unknown authority",
      "unable to get local issuer certificate",
      "self-signed certificate",
    ])
  ) {
    return "certificate";
  }
  if (
    /digest .*(mismatch|did not match)/.test(text) ||
    /sha256.*mismatch/.test(text) ||
    containsAny(text, ["hash sum mismatch", "is not signed"])
  ) {
    return "hash_not_correct";
  }
  if (containsAny(text, ["manifest unknown", "unable to locate package", "404 not found"])) {
    return "not_found";
  }
  if (
    containsAny(text, [
      "access to the resource is denied",
      "unauthorized",
      "authentication required",
      "403 forbidden",
    ])
  ) {
    return "refused";
  }
  if (
    containsAny(text, [
      "could not resolve",
      "temporary failure resolving",
      "no such host",
      "connection refused",
      "connection timed out",
      "network is unreachable",
      "i/o timeout",
    ])
  ) {
    return "no_connection";
  }
  return "not_known";
}

function markedPrograms(lines: readonly string[]): string | undefined {
  const marker = "manamurl-cause: programs_absent ";
  for (const line of lines) {
    const index = line.indexOf(marker);
    if (index === -1) {
      continue;
    }
    const programs = line.slice(index + marker.length).trim();
    return programs === "" ? undefined : programs;
  }
  return undefined;
}

export function buildFailureText(report: BuildReport): {
  what: string;
  cause: string;
  nextStep: string;
  output: string[];
} {
  const text = CAUSE_TEXT[report.cause];
  const programs = report.cause === "programs_absent" ? markedPrograms(report.lines) : undefined;
  return {
    what: `The build of the ${report.type} image did not succeed.`,
    cause: programs === undefined ? text.cause : `${text.cause}: ${programs}`,
    nextStep: text.nextStep,
    output: report.lines
      .slice(-LAST_OUTPUT_LINES)
      .map((line) => stripControlCharacters(outsideText(line, "service"))),
  };
}
