import { expect, test } from "bun:test";
import { type BuildCause, buildFailureText, findBuildCause } from "./build-failure";

const rows: readonly {
  cause: BuildCause;
  output?: string;
  unknownCause?: "timeout";
  nextStep: string;
}[] = [
  {
    cause: "no_connection",
    output: "could not resolve host: example.invalid",
    nextStep: "Examine the network of the host, or set `build.network` to `host`.",
  },
  {
    cause: "certificate",
    output: "curl: (60) SSL certificate problem: unable to get local issuer certificate",
    nextStep: "Set `build.caFile`.",
  },
  {
    cause: "refused",
    output: "403 Forbidden",
    nextStep: "Sign in to the container registry on the host with the engine program.",
  },
  {
    cause: "registry_sign_in",
    output: "manamurl-cause: registry_sign_in",
    nextStep: "Set `build.registry` to a package registry without a sign-in.",
  },
  {
    cause: "system_not_ubuntu",
    output: "manamurl-cause: system_not_ubuntu",
    nextStep: "Set `baseImage` to an Ubuntu image, or use a custom image for the project.",
  },
  {
    cause: "not_found",
    output: "manifest unknown",
    nextStep: "Correct the image name or the version.",
  },
  {
    cause: "hash_not_correct",
    output: "E: The repository 'http://x test Release' is not signed.",
    nextStep: "Do not continue. Tell the owner of the server.",
  },
  {
    cause: "no_space",
    output: "write /x: no space left on device",
    nextStep: "Remove old images with `manamurl prune`.",
  },
  {
    cause: "programs_absent",
    output: "manamurl-cause: programs_absent",
    nextStep: "Use an image with `glibc`, and with `git`, `apt-get` or `dnf`.",
  },
  {
    cause: "time_limit",
    output: "manamurl-cause: time_limit",
    nextStep: "Try again, or examine the speed of the network.",
  },
  {
    cause: "not_known",
    output: "exit status 1: xyz",
    nextStep: "Read the last lines of the output.",
  },
];

test("IMG-40: each condition of table 3 gives its cause and its next step", () => {
  for (const row of rows) {
    const cause = findBuildCause(row.output ?? "", row.unknownCause);
    expect(cause).toBe(row.cause);
    const text = buildFailureText({ type: "base", cause, lines: [] });
    expect(text.nextStep).toBe(row.nextStep);
  }
  expect(findBuildCause("anything", "timeout")).toBe("time_limit");
  const certificate = buildFailureText({ type: "base", cause: "certificate", lines: [] });
  expect(certificate.cause).toBe("A certificate that the build does not trust");
  expect(certificate.nextStep).toBe("Set `build.caFile`.");
});

test("IMG-41: the last 40 lines are shown", () => {
  const lines = Array.from({ length: 100 }, (_, index) => `line ${index + 1}`);
  const text = buildFailureText({ type: "base", cause: "not_known", lines });
  expect(text.output).toHaveLength(40);
  expect(text.output[0]).toBe("line 61");
  expect(text.output[39]).toBe("line 100");

  const control = buildFailureText({
    type: "base",
    cause: "not_known",
    lines: ["\x1b[31mred"],
  });
  expect(control.output[0]).toBe("[31mred");
  expect(control.output[0]?.includes("\x1b")).toBe(false);
});

test("IMG-42: an unknown text gives a cause that is not known", () => {
  const cause = findBuildCause("exit status 1: xyz", undefined);
  expect(cause).toBe("not_known");
  const text = buildFailureText({ type: "base", cause, lines: [] });
  expect(text.cause).toBe("Not known");
  expect(text.nextStep).toBe("Read the last lines of the output.");
});

test("IMG-9 IMG-11: the cause has the programs of the script", () => {
  expect(findBuildCause("manamurl-cause: programs_absent glibc", undefined)).toBe(
    "programs_absent",
  );
  const withPrograms = buildFailureText({
    type: "workspace",
    cause: "programs_absent",
    lines: ["manamurl-cause: programs_absent glibc"],
  });
  expect(withPrograms.cause.endsWith(": glibc")).toBe(true);
  expect(withPrograms.nextStep).toBe(
    "Use an image with `glibc`, and with `git`, `apt-get` or `dnf`.",
  );
  const withoutPrograms = buildFailureText({
    type: "workspace",
    cause: "programs_absent",
    lines: [],
  });
  expect(withoutPrograms.cause).toBe("A custom image that does not have the necessary programs");
});
