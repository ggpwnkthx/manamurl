import { describe, expect, test } from "bun:test";
import { systemClock } from "../../shared/clock";
import { ENGINE_TEXTS } from "../../testing/fake-engine/texts";
import { runHostCommand } from "../transport/host-command";
import { classifyAnswer } from "./classify";

describe("engine-results classify", () => {
  test("ENG-1: each row of table 2 gives exactly one result", () => {
    expect(classifyAnswer({ exitCode: 0, stderr: "" })).toEqual({ kind: "done" });

    for (const engine of ["podman", "docker"] as const) {
      for (const object of ["container", "volume", "network", "image", "object"] as const) {
        for (const exitCode of [125, 1]) {
          expect(classifyAnswer({ exitCode, stderr: ENGINE_TEXTS[engine][object] })).toEqual({
            kind: "absent",
          });
        }
      }
    }

    expect(classifyAnswer({ exitCode: 125, stderr: "Error: no such network x" })).toEqual({
      kind: "absent",
    });

    expect(
      classifyAnswer({
        exitCode: 125,
        stderr: 'Error: the container name "x" is already in use',
      }),
    ).toEqual({ kind: "refused", reason: "name_in_use" });
    expect(classifyAnswer({ exitCode: 125, stderr: "Error: container already exists" })).toEqual({
      kind: "refused",
      reason: "name_in_use",
    });
    expect(
      classifyAnswer({
        exitCode: 125,
        stderr: "Error: volume x is being used by the following container(s)",
      }),
    ).toEqual({ kind: "refused", reason: "object_in_use" });
    expect(classifyAnswer({ exitCode: 125, stderr: "Error: image x is in use" })).toEqual({
      kind: "refused",
      reason: "object_in_use",
    });
    expect(
      classifyAnswer({ exitCode: 125, stderr: "Error: network x has active endpoints" }),
    ).toEqual({ kind: "refused", reason: "object_in_use" });
    expect(classifyAnswer({ exitCode: 125, stderr: "Error: network x is being used" })).toEqual({
      kind: "refused",
      reason: "object_in_use",
    });
    expect(classifyAnswer({ exitCode: 125, stderr: "invalid reference format" })).toEqual({
      kind: "refused",
      reason: "refused",
    });
    expect(classifyAnswer({ exitCode: 125, stderr: "permission denied while trying" })).toEqual({
      kind: "refused",
      reason: "refused",
    });
    expect(classifyAnswer({ exitCode: 125, stderr: "invalid argument" })).toEqual({
      kind: "refused",
      reason: "refused",
    });
  });

  test("ENG-1: an image with a dependent image is in use", () => {
    expect(
      classifyAnswer({
        exitCode: 1,
        stderr:
          'conflict: unable to remove repository reference "x" (must force) - image has dependent child images',
      }),
    ).toEqual({ kind: "refused", reason: "object_in_use" });
  });

  test("ENG-5: an engine service that does not answer is not known", () => {
    expect(classifyAnswer({ exitCode: 1, stderr: ENGINE_TEXTS.noService })).toEqual({
      kind: "no_answer",
      cause: "no_engine_service",
    });
    expect(classifyAnswer({ exitCode: 1, stderr: "cannot connect to the docker daemon" })).toEqual({
      kind: "no_answer",
      cause: "no_engine_service",
    });
    expect(classifyAnswer({ exitCode: 1, stderr: "is the docker daemon running" })).toEqual({
      kind: "no_answer",
      cause: "no_engine_service",
    });
    expect(classifyAnswer({ exitCode: 1, stderr: "cannot connect to podman" })).toEqual({
      kind: "no_answer",
      cause: "no_engine_service",
    });
    expect(classifyAnswer({ exitCode: 1, stderr: "unable to connect to podman socket" })).toEqual({
      kind: "no_answer",
      cause: "no_engine_service",
    });
    expect(classifyAnswer({ exitCode: 1, stderr: "error during connect" })).toEqual({
      kind: "no_answer",
      cause: "no_engine_service",
    });
    expect(
      classifyAnswer({
        exitCode: 125,
        stderr: `${ENGINE_TEXTS.noService}\nError: no such container "x"`,
      }),
    ).toEqual({ kind: "no_answer", cause: "no_engine_service" });
  });

  test("ENG-36: an unknown error text is not known", () => {
    expect(classifyAnswer({ exitCode: 125, stderr: "xyz" })).toEqual({
      kind: "no_answer",
      cause: "error_text_not_known",
    });
    expect(classifyAnswer({ exitCode: 125, stderr: "" })).toEqual({
      kind: "no_answer",
      cause: "error_text_not_known",
    });
  });

  test("ENG-34 ENG-33 ENG-4: the route decides before the text", async () => {
    const lost = await runHostCommand(
      {
        kind: "shell",
        prefix: ["sh", "-c", "echo no such container >&2; exit 255", "x"],
      },
      { argv: ["true"], timeLimitMs: null },
      systemClock,
    );
    expect(lost.kind).toBe("unknown");
    if (lost.kind === "unknown") {
      expect(lost.cause).toBe("connection_lost");
    }

    const noProgram = await runHostCommand(
      {
        kind: "shell",
        prefix: ["sh", "-c", "echo no such container >&2; exit 127", "x"],
      },
      { argv: ["true"], timeLimitMs: null },
      systemClock,
    );
    expect(noProgram.kind).toBe("unknown");
    if (noProgram.kind === "unknown") {
      expect(noProgram.cause).toBe("no_engine_program");
    }
  });
});
