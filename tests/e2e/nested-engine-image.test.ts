import { afterAll, beforeAll, expect, test } from "bun:test";
import { profileFor } from "../../src/controller/containers/seccomp-profile";
import { changeEngine, type EngineAccess } from "../../src/controller/engine-results/engine";
import { readEngineFacts } from "../../src/controller/hosts/engine-facts";
import { readSystemFacts } from "../../src/controller/hosts/system-facts";
import { engineImageDefinition } from "../../src/controller/images/engine-image";
import { createImageBuilder } from "../../src/controller/images/image-builder";
import { imageName } from "../../src/controller/images/image-name";
import { subordinateRanges } from "../../src/controller/nested-engine/subordinate-ids";
import { systemClock } from "../../src/shared/clock";
import { notKnown } from "../../src/shared/known";
import { makeTestAuthority } from "../../src/testing/certificates";
import { forEachTarget } from "../../src/testing/e2e-target";
import { targetBuildSettings } from "../../src/testing/target-images";

const TRIAL_OPTIONS = [
  "--user",
  "59000:59000",
  "--cap-drop=ALL",
  "--cap-add=SETUID,SETGID",
  "--device",
  "/dev/fuse",
  "--device",
  "/dev/net/tun",
  "--security-opt",
  "seccomp=/dev/stdin",
  "--security-opt",
  "label=disable",
  "--security-opt",
  "unmask=ALL",
  "--read-only",
  "--volume",
  "STORAGE_VOLUME:/storage",
  "--tmpfs",
  "/run",
  "--tmpfs",
  "/tmp",
] as const;

const SUBORDINATE_RANGES = [
  { first: 1, count: 58999 },
  { first: 59001, count: 6535 },
] as const;
const HIGH_SUBORDINATE_RANGE = [{ first: 2000000000, count: 65536 }] as const;

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const imageBuilder = createImageBuilder();

function trialOptions(volumeName: string): string[] {
  return TRIAL_OPTIONS.map((option) =>
    option === "STORAGE_VOLUME:/storage" ? `${volumeName}:/storage` : option,
  );
}

async function ensure(request: Parameters<typeof imageBuilder.ensure>[0]): Promise<void> {
  const result = await imageBuilder.ensure(request);
  if (result.kind !== "success") {
    throw new Error(`${result.message} ${result.externalText ?? ""}`);
  }
}

async function execIn(
  engine: EngineAccess,
  container: string,
  script: string,
  shell = "sh",
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const result = await changeEngine(engine, {
    args: ["exec", container, shell, "-c", script],
    timeLimitMs: 30000,
  });
  if (result.kind !== "success") {
    throw new Error(`${result.message} ${result.externalText ?? ""}`);
  }
  if (!result.value.found) {
    throw new Error("the engine gave no answer for exec");
  }
  const output = result.value.item;
  return {
    exitCode: output.exitCode,
    stdout: decoder.decode(output.stdout),
    stderr: output.stderr,
  };
}

const PING_SCRIPT =
  "exec 3<>/dev/tcp/127.0.0.1/2375\nprintf 'GET /_ping HTTP/1.0\\r\\n\\r\\n' >&3\ncat <&3";

async function ping(engine: EngineAccess, container: string): Promise<boolean> {
  const result = await changeEngine(engine, {
    args: ["exec", container, "bash", "-c", PING_SCRIPT],
    timeLimitMs: 5000,
  });
  if (result.kind !== "success" || !result.value.found) {
    return false;
  }
  return decoder.decode(result.value.item.stdout).includes("OK");
}

async function waitForPing(engine: EngineAccess, container: string): Promise<void> {
  const deadline = systemClock.now() + 30000;
  for (;;) {
    if (await ping(engine, container)) {
      return;
    }
    if (systemClock.now() >= deadline) {
      throw new Error("the nested engine service did not answer /_ping within 30000 ms");
    }
    await new Promise<void>((resolve) => {
      systemClock.after(500, resolve);
    });
  }
}

async function servicePid(engine: EngineAccess, container: string): Promise<string> {
  const result = await execIn(
    engine,
    container,
    [
      "for p in /proc/[0-9]*; do",
      '  cmd=$(tr "\\0" " " < "$p/cmdline" 2>/dev/null)',
      '  case "$cmd" in',
      '    *system*service*) printf "%s\\n" "$p" | cut -d/ -f3; exit 0;;',
      "  esac",
      "done",
      "exit 1",
    ].join("\n"),
  );
  expect(result.exitCode).toBe(0);
  const pid = result.stdout.trim();
  expect(pid.length).toBeGreaterThan(0);
  return pid;
}

forEachTarget("nested engine image", (target) => {
  let containerName = "";
  let certificateText = "";
  let image = "";

  beforeAll(async () => {
    const authority = await makeTestAuthority();
    certificateText = authority.certificate.trim();
    const settings = {
      ...targetBuildSettings(target),
      certificates: [authority.certificate],
    };
    const engineFacts = await readEngineFacts(target.engine);
    if (engineFacts.kind !== "success") {
      throw new Error(`${engineFacts.kind}: ${engineFacts.message}`);
    }
    const systemFacts = await readSystemFacts(target.engine.route, target.engine.clock);
    if (systemFacts.kind !== "success") {
      throw new Error(`${systemFacts.kind}: ${systemFacts.message}`);
    }
    if (!systemFacts.value.processor.known) {
      throw new Error("the processor type of the host is not known");
    }
    const engineProfile = profileFor("engine", systemFacts.value.processor.value);
    if (engineProfile.kind !== "success") {
      throw new Error(engineProfile.message);
    }
    const ranges = subordinateRanges({
      engine: engineFacts.value,
      system: systemFacts.value,
      mark: notKnown("e2e"),
      at: target.engine.clock.now(),
    });
    if (ranges.kind !== "success") {
      throw new Error(`${ranges.kind}: ${ranges.message}`);
    }
    const definition = engineImageDefinition(settings, ranges.value);
    await ensure({ hostId: target.name, engine: target.engine, definition });
    image = imageName(definition);
    containerName = `engine-${target.runId}`;
    const volume = await changeEngine(target.engine, {
      args: ["volume", "create", "--label", `manamurl.test=${target.runId}`, containerName],
    });
    expect(volume.kind).toBe("success");
    const created = await changeEngine(target.engine, {
      args: ["create", "--name", containerName, ...trialOptions(containerName), image],
      stdin: encoder.encode(JSON.stringify(engineProfile.value)),
    });
    expect(created.kind).toBe("success");
    const started = await changeEngine(target.engine, {
      args: ["start", containerName],
    });
    expect(started.kind).toBe("success");
    await waitForPing(target.engine, containerName);
  }, 2700000);

  afterAll(async () => {
    if (containerName === "") {
      return;
    }
    await changeEngine(target.engine, {
      args: ["rm", "--force", containerName],
    });
  });

  test("NST-3: the service listens only on the loopback address", async () => {
    const listeners = await execIn(
      target.engine,
      containerName,
      [
        "for file in /proc/net/tcp /proc/net/tcp6; do",
        '  awk \'$4 == "0A" {print $2}\' "$file"',
        "done",
      ].join("\n"),
    );
    expect(listeners.exitCode).toBe(0);
    const listed = listeners.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    expect(listed).toEqual(["0100007F:0947"]);
    const response = await execIn(target.engine, containerName, PING_SCRIPT, "bash");
    expect(response.exitCode).toBe(0);
    expect(response.stdout).toContain("OK");
  });

  test("NST-29: the service starts with the engine profile", async () => {
    const status = await execIn(target.engine, containerName, "cat /proc/1/status");
    expect(status.exitCode).toBe(0);
    expect(status.stdout).toMatch(/^Seccomp:\s*2$/m);
    const response = await execIn(target.engine, containerName, PING_SCRIPT, "bash");
    expect(response.exitCode).toBe(0);
    expect(response.stdout).toContain("OK");
  });

  test("NST-4: the service has no idle timeout", async () => {
    const pid = await servicePid(target.engine, containerName);
    const cmdline = await execIn(
      target.engine,
      containerName,
      `tr '\\0' ' ' < /proc/${pid}/cmdline`,
    );
    expect(cmdline.exitCode).toBe(0);
    expect(cmdline.stdout).toContain("--time=0");
  });

  test("NST-11: the home directory of the service is in the storage volume", async () => {
    const pid = await servicePid(target.engine, containerName);
    const environ = await execIn(
      target.engine,
      containerName,
      `tr '\\0' '\\n' < /proc/${pid}/environ`,
    );
    expect(environ.exitCode).toBe(0);
    const home = environ.stdout.split(/\r?\n/).find((line) => line.startsWith("HOME="));
    expect(home).toBe("HOME=/storage/home");
  });

  test("NST-14: users and groups have the same ranges", async () => {
    const subuid = await execIn(target.engine, containerName, "cat /etc/subuid");
    expect(subuid.exitCode).toBe(0);
    const subgid = await execIn(target.engine, containerName, "cat /etc/subgid");
    expect(subgid.exitCode).toBe(0);
    expect(subuid.stdout).toBe("engine:1:58999\nengine:59001:6535\n");
    expect(subuid.stdout).toBe(subgid.stdout);

    const settings = {
      ...targetBuildSettings(target),
      certificates: [certificateText],
    };
    const withNamespace = engineImageDefinition(settings, SUBORDINATE_RANGES);
    const high = engineImageDefinition(settings, HIGH_SUBORDINATE_RANGE);
    expect(imageName(high)).not.toBe(imageName(withNamespace));
  });

  test("NST-17: no regular file has a setuid or setgid bit", async () => {
    const privileges = await changeEngine(target.engine, {
      args: [
        "run",
        "--rm",
        "--user",
        "0:0",
        "--entrypoint",
        "find",
        image,
        "/",
        "-xdev",
        "-type",
        "f",
        "-perm",
        "/6000",
      ],
      timeLimitMs: 30000,
    });
    expect(privileges.kind).toBe("success");
    if (privileges.kind !== "success" || !privileges.value.found) {
      throw new Error("the engine gave no answer for the find container");
    }
    const output = privileges.value.item;
    expect(output.exitCode).toBe(0);
    expect(decoder.decode(output.stdout)).toBe("");
    expect(output.stderr).toBe("");
  });

  test("NST-18: newuidmap has only cap_setuid", async () => {
    const capabilities = await execIn(target.engine, containerName, "getcap /usr/bin/newuidmap");
    expect(capabilities.exitCode).toBe(0);
    expect(capabilities.stdout.trim()).toMatch(/^\/usr\/bin\/newuidmap cap_setuid[=+]ep$/);
  });

  test("NST-19: newgidmap has only cap_setgid", async () => {
    const capabilities = await execIn(target.engine, containerName, "getcap /usr/bin/newgidmap");
    expect(capabilities.exitCode).toBe(0);
    expect(capabilities.stdout.trim()).toMatch(/^\/usr\/bin\/newgidmap cap_setgid[=+]ep$/);
    const all = await execIn(target.engine, containerName, "getcap -r / 2>/dev/null");
    expect(all.exitCode).toBe(0);
    const lines = all.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    expect(lines.length).toBe(2);
  });

  test("IMG-17: the engine image trusts the certificates", async () => {
    const certificates = await execIn(
      target.engine,
      containerName,
      "cat /etc/ssl/certs/ca-certificates.crt",
    );
    expect(certificates.exitCode).toBe(0);
    expect(certificates.stdout).toContain(certificateText);
  });
});
