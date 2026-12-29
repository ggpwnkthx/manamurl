import { expect, test } from "bun:test";
import { systemClock } from "../../shared/clock";
import { makeTar } from "../../shared/tar";
import { makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { changeEngine, type EngineAccess } from "../engine-results/engine";

const encoder = new TextEncoder();

test("TRN-6: the build context and the profile go through standard input", async () => {
  const fake = await makeFakeEngine("podman");
  try {
    fake.setRules([
      { match: ["build"], answer: { exitCode: 0 } },
      { match: ["create"], answer: { exitCode: 0 } },
    ]);
    const engine: EngineAccess = {
      kind: "podman",
      program: fake.program,
      route: { kind: "local" },
      clock: systemClock,
    };

    const archive = makeTar([
      { path: "Dockerfile", mode: 0o644, contents: encoder.encode("FROM scratch\n") },
      { path: "a.txt", mode: 0o644, contents: encoder.encode("contents\n") },
    ]);
    const built = await changeEngine(engine, {
      args: ["build", "--tag", "localhost/x:1", "-"],
      stdin: archive,
    });
    expect(built.kind).toBe("success");

    const profile = encoder.encode(
      JSON.stringify({ defaultAction: "SCMP_ACT_ALLOW", syscalls: [] }),
    );
    const created = await changeEngine(engine, {
      args: ["create", "--security-opt", "seccomp=/dev/stdin", "image"],
      stdin: profile,
    });
    expect(created.kind).toBe("success");

    const calls = fake.calls();
    expect(calls.map((call) => call.argv)).toEqual([
      ["build", "--tag", "localhost/x:1", "-"],
      ["create", "--security-opt", "seccomp=/dev/stdin", "image"],
    ]);
    const buildCall = calls[0];
    const createCall = calls[1];
    if (buildCall === undefined || createCall === undefined) {
      throw new Error("the fake engine did not record both calls");
    }
    expect(Array.from(Buffer.from(buildCall.stdin, "base64"))).toEqual(Array.from(archive));
    expect(Array.from(Buffer.from(createCall.stdin, "base64"))).toEqual(Array.from(profile));

    for (const call of calls) {
      for (const arg of call.argv) {
        const equals = arg.indexOf("=");
        const value = equals === -1 ? arg : arg.slice(equals + 1);
        if (value.startsWith("/")) {
          expect(value).toBe("/dev/stdin");
        }
      }
    }
  } finally {
    fake.remove();
  }
});
