import { afterAll, beforeAll, expect, test } from "bun:test";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import { addressAt } from "../../src/controller/network-access/workspace-network";
import { assertNever } from "../../src/shared/bug";
import { forEachTarget } from "../../src/testing/e2e-target";
import { startTestDestination, type TestDestination } from "../../src/testing/test-destination";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

function labelOf(item: unknown, key: string): string | undefined {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    return undefined;
  }
  const record = item as Record<string, unknown>;
  const candidates: unknown[] = [record.labels, record.Labels];
  const config = record.Config;
  if (typeof config === "object" && config !== null && !Array.isArray(config)) {
    const configRecord = config as Record<string, unknown>;
    candidates.push(configRecord.Labels, configRecord.labels);
  }
  for (const candidate of candidates) {
    if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
      continue;
    }
    const value = (candidate as Record<string, unknown>)[key];
    if (typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

async function subnetOf(workspace: TestWorkspace): Promise<string> {
  const names = workspaceNames(workspace.id);
  const inspected = await workspace.engine.inspect("network", names.network);
  switch (inspected.kind) {
    case "failure":
    case "unknown":
      throw new Error(inspected.message);
    case "success": {
      if (!inspected.value.found) {
        throw new Error(`the network ${names.network} does not exist`);
      }
      const subnet = labelOf(inspected.value.item, "manamurl.subnet");
      if (subnet === undefined) {
        throw new Error(`the network ${names.network} has no subnet label`);
      }
      return subnet;
    }
    default:
      return assertNever(inspected);
  }
}

forEachTarget("network-modes", (target) => {
  let destination: TestDestination | undefined;
  let publicWorkspace: TestWorkspace | undefined;
  let openWorkspace: TestWorkspace | undefined;
  let publicSubnet = "";
  let openSubnet = "";

  beforeAll(async () => {
    destination = await startTestDestination(target);
    publicWorkspace = await makeTestWorkspace(target, {
      network: { mode: "public", rules: { mode: "public" } },
    });
    await destination.attach(workspaceNames(publicWorkspace.id).gate);
    openWorkspace = await makeTestWorkspace(target, { network: { mode: "open" } });
    await destination.attach(openWorkspace.name);
    publicSubnet = await subnetOf(publicWorkspace);
    openSubnet = await subnetOf(openWorkspace);
  });

  afterAll(async () => {
    try {
      if (openWorkspace !== undefined) {
        await openWorkspace.cleanup();
      }
    } finally {
      try {
        if (publicWorkspace !== undefined) {
          await publicWorkspace.cleanup();
        }
      } finally {
        if (destination !== undefined) {
          await destination.cleanup();
        }
      }
    }
  });

  test("EGR-9 EGR-10: programs of the workspace use the gate", async () => {
    if (destination === undefined || publicWorkspace === undefined) {
      throw new Error("the shared destination and public workspace are not ready");
    }
    const proxy = `http://${addressAt(publicSubnet, 2)}:3128`;
    const expected: Record<string, string> = {
      HTTP_PROXY: proxy,
      HTTPS_PROXY: proxy,
      http_proxy: proxy,
      https_proxy: proxy,
      NO_PROXY: "localhost,127.0.0.1,::1",
      no_proxy: "localhost,127.0.0.1,::1",
    };
    for (const [key, value] of Object.entries(expected)) {
      const printed = await publicWorkspace.exec(["printenv", key]);
      expect(printed.exitCode).toBe(0);
      expect(printed.stdout.trim()).toBe(value);
    }

    const throughGate = await publicWorkspace.exec([
      "curl",
      "--silent",
      "--show-error",
      "--max-time",
      "20",
      "--proxytunnel",
      "http://listed.test:443/",
    ]);
    expect(throughGate.exitCode).toBe(0);
    expect(throughGate.stdout).toContain("destination 443");
    expect(await destination.log()).toContain("443 GET / HTTP/1.1");

    const direct = await publicWorkspace.exec([
      "curl",
      "--silent",
      "--show-error",
      "--noproxy",
      "*",
      "--connect-timeout",
      "5",
      `http://${destination.address}/`,
    ]);
    expect(direct.exitCode).toBe(7);
  });

  test("EGR-38 EGR-40: an HTTP request goes through the gate", async () => {
    if (publicWorkspace === undefined) {
      throw new Error("the shared public workspace is not ready");
    }
    const response = await publicWorkspace.exec([
      "curl",
      "--silent",
      "--show-error",
      "--max-time",
      "20",
      "http://listed.test/",
    ]);
    expect(response.exitCode).toBe(0);
    expect(response.stdout).toContain("destination 80");
    expect(response.stdout).toContain("Host: listed.test");
    expect(response.stdout).toContain("Connection: close");
  });

  test("EGR-2 EGR-11: the mode open has a direct route and no gate", async () => {
    if (destination === undefined || openWorkspace === undefined) {
      throw new Error("the shared destination and open workspace are not ready");
    }
    const inspected = await openWorkspace.engine.inspect(
      "container",
      workspaceNames(openWorkspace.id).gate,
    );
    expect(inspected.kind).toBe("success");
    if (inspected.kind === "success") {
      expect(inspected.value.found).toBe(false);
    }

    const printed = await openWorkspace.exec(["printenv", "HTTP_PROXY"]);
    expect(printed.exitCode).toBe(1);

    const routes = await openWorkspace.exec(["cat", "/proc/net/route"]);
    expect(routes.exitCode).toBe(0);
    const hasDefaultRoute = routes.stdout
      .split(/\r?\n/)
      .some((line) => line.split(/\s+/)[1] === "00000000");
    expect(hasDefaultRoute).toBe(true);

    const direct = await openWorkspace.exec([
      "curl",
      "--silent",
      "--show-error",
      "--noproxy",
      "*",
      "--connect-timeout",
      "5",
      `http://${destination.address}/`,
    ]);
    expect(direct.exitCode).toBe(0);
    expect(direct.stdout).toContain("destination 80");
  });

  test("EGR-9: the gate refuses the metadata address and the local network", async () => {
    if (publicWorkspace === undefined) {
      throw new Error("the shared public workspace is not ready");
    }
    const gateName = workspaceNames(publicWorkspace.id).gate;
    const requests = [
      "http://169.254.169.254:80/",
      `http://${addressAt(publicSubnet, 1)}:80/`,
      `http://${addressAt(openSubnet, 3)}:8080/`,
    ];
    for (const url of requests) {
      const refused = await publicWorkspace.exec([
        "curl",
        "--silent",
        "--show-error",
        "--proxytunnel",
        "--output",
        "/dev/null",
        "--write-out",
        "%{http_connect}",
        url,
      ]);
      expect(refused.stdout.trim()).toBe("403");
    }

    const logs = await publicWorkspace.engine.read(["logs", gateName]);
    switch (logs.kind) {
      case "failure":
      case "unknown":
        throw new Error(logs.message);
      case "success": {
        const privateLines = logs.value.stdout
          .split(/\r?\n/)
          .filter((line) => line.trim().length > 0)
          .filter((line) => {
            try {
              const parsed = JSON.parse(line) as { reason?: unknown };
              return parsed.reason === "private";
            } catch {
              return false;
            }
          });
        expect(privateLines).toHaveLength(3);
        break;
      }
      default:
        return assertNever(logs);
    }
  });
});
