import { expect, test } from "bun:test";
import { found, success, unknown } from "../../shared/outcome";
import { makeRecordingEngine } from "../../testing/recording-engine";
import { type HelperJob, runHelper } from "./helper-container";

const ids = {
  randomId: (length: number): string => "abcdefghij".slice(0, length),
  randomBytes: (count: number): Uint8Array => new Uint8Array(count),
};

function job(stdin: string): HelperJob {
  return {
    image: "localhost/manamurl-test:helper",
    projectId: "bbbbbb",
    volumes: [{ name: "manamurl-repo-bbbbbb", at: "/manamurl/repo" }],
    argv: ["sh", "-c", "cat > /manamurl/repo/a"],
    stdin,
  };
}

test("DAT-28: the helper gets the job through its own standard input", async () => {
  const name = "manamurl-helper-abcdefghij";
  const engine = makeRecordingEngine((call) => {
    if (call.method === "change" && call.args[0] === "create") {
      return success({ stdout: "", stderr: "" });
    }
    if (call.method === "run") {
      return success({ exitCode: 0, stdout: "out", stderr: "err" });
    }
    if (call.method === "inspect") {
      return success(found({ State: { Status: "exited", ExitCode: 7 } }));
    }
    if (call.method === "change" && call.args[0] === "rm") {
      return success({ stdout: "", stderr: "" });
    }
    throw new Error(`unexpected call ${call.method} ${call.args.join(" ")}`);
  });

  const result = await runHelper(engine, ids, job("job"));
  expect(result.kind).toBe("success");
  if (result.kind === "success") {
    expect(result.value.exitCode).toBe(7);
    expect(result.value.stdout).toBe("out");
    expect(result.value.stderr).toBe("err");
  }
  expect(engine.calls).toHaveLength(4);

  const created = engine.calls[0];
  expect(created?.method).toBe("change");
  expect(created?.args[0]).toBe("create");
  expect(created?.stdin?.startsWith('{"defaultAction"')).toBe(true);

  const started = engine.calls[1];
  expect(started?.method).toBe("run");
  expect(started?.args).toEqual(["start", "--attach", "--interactive", name]);
  expect(started?.stdin).toBe("job");

  const inspected = engine.calls[2];
  expect(inspected?.method).toBe("inspect");
  expect(inspected?.args).toEqual(["container", name]);

  const removed = engine.calls[3];
  expect(removed?.method).toBe("change");
  expect(removed?.args).toEqual(["rm", name]);

  const stoppedEngine = makeRecordingEngine((call) => {
    if (call.method === "change" && call.args[0] === "create") {
      return success({ stdout: "", stderr: "" });
    }
    if (call.method === "run") {
      return success({ exitCode: 0, stdout: "", stderr: "" });
    }
    if (call.method === "inspect") {
      return success(found({ State: { Status: "stopped", ExitCode: 9 } }));
    }
    if (call.method === "change" && call.args[0] === "rm") {
      return success({ stdout: "", stderr: "" });
    }
    throw new Error(`unexpected call ${call.method} ${call.args.join(" ")}`);
  });
  const stopped = await runHelper(stoppedEngine, ids, job("job"));
  expect(stopped.kind).toBe("success");
  if (stopped.kind === "success") {
    expect(stopped.value.exitCode).toBe(9);
  }
  expect(stoppedEngine.calls).toHaveLength(4);
});

test("DAT-28: a helper whose end is not known is not repeated", async () => {
  const engine = makeRecordingEngine((call) => {
    if (call.method === "change" && call.args[0] === "create") {
      return success({ stdout: "", stderr: "" });
    }
    if (call.method === "run") {
      return unknown("timeout", "x");
    }
    if (call.method === "inspect") {
      return success(found({ State: { Status: "exited", ExitCode: 0 } }));
    }
    if (call.method === "change" && call.args[0] === "rm") {
      return success({ stdout: "", stderr: "" });
    }
    throw new Error(`unexpected call ${call.method} ${call.args.join(" ")}`);
  });

  const result = await runHelper(engine, ids, job("job"));
  expect(result.kind).toBe("unknown");
  if (result.kind === "unknown") {
    expect(result.message).toBe("it is not known if the helper container ended");
  }
  const creates = engine.calls.filter(
    (call) => call.method === "change" && call.args[0] === "create",
  );
  expect(creates).toHaveLength(1);
  const removes = engine.calls.filter((call) => call.method === "change" && call.args[0] === "rm");
  expect(removes).toHaveLength(0);
});
