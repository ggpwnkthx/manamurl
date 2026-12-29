import { beforeAll, expect, test } from "bun:test";
import { readEngine } from "../../src/controller/engine-results/engine";
import { PINS } from "../../src/controller/images/pins";
import { type E2eTarget, forEachTarget } from "../../src/testing/e2e-target";
import { targetBaseImage } from "../../src/testing/target-images";

const decoder = new TextDecoder();

function exitCodes(output: string): Map<string, number> {
  const codes = new Map<string, number>();
  for (const line of output.split("\n")) {
    const lastSpace = line.lastIndexOf(" ");
    if (lastSpace === -1) {
      continue;
    }
    const code = Number(line.slice(lastSpace + 1));
    if (Number.isInteger(code)) {
      codes.set(line.slice(0, lastSpace), code);
    }
  }
  return codes;
}

function checkScript(commands: readonly string[]): string {
  const lines = ['check() { "$@" >/dev/null 2>&1; code=$?; printf \'%s %s\\n\' "$*" "$code"; }'];
  for (const command of commands) {
    lines.push(`check ${command}`);
  }
  return lines.join("\n");
}

forEachTarget("base image", (target) => {
  let image: string;

  beforeAll(async () => {
    image = await targetBaseImage(target);
  }, 2700000);

  async function runScript(engine: E2eTarget["engine"], script: string): Promise<string> {
    const result = await readEngine(engine, {
      args: ["run", "--rm", image, "bash", "-c", script],
      timeLimitMs: 120000,
    });
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      throw new Error(result.message);
    }
    expect(result.value.found).toBe(true);
    if (!result.value.found) {
      throw new Error("the container gave no output");
    }
    expect(result.value.item.exitCode).toBe(0);
    return decoder.decode(result.value.item.stdout);
  }

  test("IMG-1: each tool of table 2 without the clients starts in the base image", async () => {
    const commands = [
      "git --version",
      "git-lfs --version",
      "gh --version",
      "patch --version",
      "diff --version",
      "rg --version",
      "fd --version",
      "jq --version",
      "less --version",
      "file --version",
      "curl --version",
      "xz --version",
      "zstd --version",
      "node --version",
      "npm --version",
      "bun --version",
      "python3 --version",
      "gcc --version",
      "make --version",
      "pkg-config --version",
      "ps --version",
      "tini --version",
      "zip -v",
      "unzip -v",
      "lsof -v",
      "openssl version",
      "ssh -V",
      "bzip2 --help",
      "python3 -m pip --version",
      "python3 -m venv /tmp/v",
    ];
    const output = await runScript(target.engine, checkScript(commands));
    const codes = exitCodes(output);
    for (const command of commands) {
      expect(codes.get(command)).toBe(0);
    }
  });

  test("IMG-1: the three container clients start in the base image", async () => {
    const commands = ["docker --version", "docker compose version", "podman --version"];
    const output = await runScript(target.engine, checkScript(commands));
    const codes = exitCodes(output);
    for (const command of commands) {
      expect(codes.get(command)).toBe(0);
    }
  });

  test("IMG-1: the image contains no engine", async () => {
    const script = ["command -v dockerd", "command -v containerd", "command -v runc", "true"].join(
      "\n",
    );
    const output = await runScript(target.engine, script);
    expect(output.trim()).toBe("");
  });

  test("TST-30: the image has the pinned versions of Node, Bun and npm", async () => {
    const script = [
      "node --version",
      "printf 'node --version %s\\n' \"$?\"",
      "bun --version",
      "printf 'bun --version %s\\n' \"$?\"",
      "npm --version",
      "printf 'npm --version %s\\n' \"$?\"",
    ].join("\n");
    const output = await runScript(target.engine, script);
    const codes = exitCodes(output);
    expect(codes.get("node --version")).toBe(0);
    expect(codes.get("bun --version")).toBe(0);
    expect(codes.get("npm --version")).toBe(0);
    const lines = output.split("\n").map((line) => line.trim());
    expect(lines).toContain(`v${PINS.packages.node.version}`);
    expect(lines).toContain(PINS.packages.bun.version);
    expect(lines).toContain(PINS.packages.npm.version);
  });

  test("IMG-17: Node trusts the certificates of the image", async () => {
    const script = [
      "node -p 'process.env.NODE_EXTRA_CA_CERTS'",
      "printf 'node -p process.env.NODE_EXTRA_CA_CERTS %s\\n' \"$?\"",
    ].join("\n");
    const output = await runScript(target.engine, script);
    const codes = exitCodes(output);
    expect(codes.get("node -p process.env.NODE_EXTRA_CA_CERTS")).toBe(0);
    const lines = output.split("\n").map((line) => line.trim());
    expect(lines).toContain("/etc/ssl/certs/ca-certificates.crt");
  });
});
