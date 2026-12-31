import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type FakeSsh, makeFakeSsh } from "../../testing/fake-ssh";
import { TestClock } from "../../testing/test-clock";
import { runHostCommand } from "./host-command";
import { type SshSettings, sshArguments } from "./ssh-arguments";
import { makeSshRoute } from "./ssh-route";

const decoder = new TextDecoder();
const fakes: FakeSsh[] = [];
const directories: string[] = [];

async function makeRoute(ssh: SshSettings): Promise<{
  route: ReturnType<typeof makeSshRoute>;
  fake: FakeSsh;
  directory: string;
}> {
  const fake = await makeFakeSsh();
  fakes.push(fake);
  const directory = await mkdtemp(join(tmpdir(), "manamurl-ssh-route-"));
  directories.push(directory);
  const currentPath = process.env.PATH;
  const env = {
    PATH: currentPath === undefined ? fake.directory : `${fake.directory}:${currentPath}`,
  };
  const route = makeSshRoute(ssh, { directory, clock: new TestClock(0), env });
  return { route, fake, directory };
}

afterEach(async () => {
  for (const fake of fakes.splice(0)) {
    await fake.remove();
  }
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

test("TRN-9 TRN-10 TRN-11 TRN-12 TRN-13 TRN-15: the options are complete", async () => {
  const ssh: SshSettings = { target: "me@host.example", port: 2222, identityFile: "/k" };
  const { route, fake, directory } = await makeRoute(ssh);
  fake.setAction({ kind: "answer", stdout: "", exitCode: 0 });

  const result = await runHostCommand(
    route,
    { argv: ["podman", "ps"], timeLimitMs: null },
    new TestClock(0),
  );
  expect(result.kind).toBe("success");

  const lines = fake.lines();
  expect(lines).toHaveLength(1);
  const line = lines[0] ?? [];
  expect(line).toEqual([
    "-T",
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=10",
    "-o",
    "ServerAliveInterval=15",
    "-o",
    "ServerAliveCountMax=3",
    "-o",
    "ForwardAgent=no",
    "-o",
    "ForwardX11=no",
    "-o",
    "ClearAllForwardings=yes",
    "-o",
    "PermitLocalCommand=no",
    "-o",
    "ControlMaster=auto",
    "-o",
    "ControlPersist=600",
    "-o",
    `ControlPath=${directory}/0`,
    "-p",
    "2222",
    "-i",
    "/k",
    "--",
    ssh.target,
    "podman ps",
  ]);
  expect(line.at(-3)).toBe("--");
  expect(line.at(-2)).toBe(ssh.target);
});

test("TRN-10: only the login mode has no BatchMode", () => {
  const ssh: SshSettings = { target: "me@host.example", port: 2222, identityFile: "/k" };
  const batch = sshArguments(ssh, "/c", "batch");
  const login = sshArguments(ssh, "/c", "login");

  const index = batch.findIndex(
    (word, position) => word === "-o" && batch[position + 1] === "BatchMode=yes",
  );
  expect(index).toBeGreaterThanOrEqual(0);
  expect(login).toEqual([...batch.slice(0, index), ...batch.slice(index + 2)]);
});

test("TRN-3: the remote command is one quoted line", async () => {
  const { route, fake } = await makeRoute({ target: "me@host.example" });
  fake.setAction({ kind: "answer", stdout: "", exitCode: 0 });

  const result = await runHostCommand(
    route,
    { argv: ["podman", "ps", "--filter", "a b"], timeLimitMs: null },
    new TestClock(0),
  );
  expect(result.kind).toBe("success");
  expect(fake.lines()[0]?.at(-1)).toBe("podman ps --filter 'a b'");
});

test("TRN-3: a lost connection is unknown and a remote exit code is an answer", async () => {
  const { route, fake } = await makeRoute({ target: "me@host.example" });
  fake.setAction({ kind: "refuse", stderr: "Connection reset" });

  const lost = await runHostCommand(
    route,
    { argv: ["podman", "ps"], timeLimitMs: null },
    new TestClock(0),
  );
  expect(lost.kind).toBe("unknown");
  if (lost.kind === "unknown") {
    expect(lost.cause).toBe("connection_lost");
    expect(lost.externalText).toBe("Connection reset");
  }

  fake.setAction({ kind: "answer", stdout: "out\n", exitCode: 1 });
  const answered = await runHostCommand(
    route,
    { argv: ["podman", "ps"], timeLimitMs: null },
    new TestClock(0),
  );
  expect(answered.kind).toBe("success");
  if (answered.kind === "success") {
    expect(answered.value.exitCode).toBe(1);
    expect(decoder.decode(answered.value.stdout)).toBe("out\n");
  }
});
