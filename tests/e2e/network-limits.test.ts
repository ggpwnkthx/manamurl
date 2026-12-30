import { afterAll, beforeAll, expect, test } from "bun:test";
import { workspaceNames } from "../../src/controller/data-model/object-names";
import type { EngineAccess } from "../../src/controller/engine-results/engine";
import { assertNever } from "../../src/shared/bug";
import { forEachTarget } from "../../src/testing/e2e-target";
import {
  startPrivateDestination,
  startTestDestination,
  type TestDestination,
} from "../../src/testing/test-destination";
import { makeTestWorkspace, type TestWorkspace } from "../../src/testing/workspace-target";

type RequestResult = "permitted" | "refused";

type Row = {
  url: string;
  direct: boolean;
  expected: RequestResult;
};

async function request(
  workspace: TestWorkspace,
  url: string,
  direct: boolean,
): Promise<RequestResult> {
  const parsed = new URL(url);
  const port = parsed.port === "" ? (parsed.protocol === "https:" ? 443 : 80) : Number(parsed.port);
  const tunnel = port === 443 || port === 8443 || port === 25;
  const args = [
    "curl",
    "--silent",
    "--show-error",
    "--output",
    "/dev/null",
    "--write-out",
    "%{http_code} %{http_connect}",
    "--connect-timeout",
    "5",
    ...(direct ? ["--noproxy", "*"] : []),
    ...(tunnel ? ["--proxytunnel"] : []),
    url,
  ];
  const result = await workspace.exec(args);
  const [code = "", connect = ""] = result.stdout.trim().split(/\s+/);
  const output = `exit code ${result.exitCode}, stdout ${JSON.stringify(result.stdout)}, stderr ${JSON.stringify(result.stderr)}`;
  if (code === "200") {
    return "permitted";
  }
  if (code === "403" || connect === "403") {
    return "refused";
  }
  if (direct && result.exitCode === 7) {
    return "refused";
  }
  throw new Error(`the request to ${url} gave an unexpected result: ${output}`);
}

function urlOf(host: string, port = 80): string {
  return `http://${host}${port === 80 ? "" : `:${port}`}/`;
}

forEachTarget("network limits", (target) => {
  let openWorkspace: TestWorkspace;
  let publicWorkspace: TestWorkspace;
  let allowlistWorkspace: TestWorkspace;
  let destination: TestDestination;
  let privateDestination: TestDestination;
  let targetEngine: EngineAccess;

  beforeAll(async () => {
    targetEngine = target.engine;
    destination = await startTestDestination(target);
    privateDestination = await startPrivateDestination(target);
    openWorkspace = await makeTestWorkspace(target, {
      network: { mode: "open" },
    });
    publicWorkspace = await makeTestWorkspace(target, {
      network: { mode: "public", rules: { mode: "public" } },
    });
    allowlistWorkspace = await makeTestWorkspace(target, {
      network: {
        mode: "allowlist",
        rules: { mode: "allowlist", allow: ["listed.test", "private.test"] },
      },
    });
    const gateNames = [
      workspaceNames(publicWorkspace.id).gate,
      workspaceNames(allowlistWorkspace.id).gate,
    ];
    const containers = [openWorkspace.name, ...gateNames];
    for (const container of containers) {
      await destination.attach(container);
      await privateDestination.attach(container);
    }
  });

  afterAll(async () => {
    await openWorkspace.cleanup();
    await publicWorkspace.cleanup();
    await allowlistWorkspace.cleanup();
    await privateDestination.cleanup();
    await destination.cleanup();
    void targetEngine;
  });

  test("TST-14: a workspace connects only to the addresses that its mode permits", async () => {
    const openRows: Row[] = [
      {
        url: urlOf(destination.address),
        direct: true,
        expected: "permitted",
      },
      {
        url: urlOf(privateDestination.address),
        direct: true,
        expected: "permitted",
      },
    ];
    const publicRows: Row[] = [
      { url: urlOf("listed.test", 80), direct: false, expected: "permitted" },
      { url: urlOf("listed.test", 443), direct: false, expected: "permitted" },
      { url: urlOf("listed.test", 8443), direct: false, expected: "permitted" },
      { url: urlOf("listed.test", 25), direct: false, expected: "refused" },
      { url: urlOf("private.test", 80), direct: false, expected: "refused" },
      { url: urlOf(privateDestination.address, 80), direct: false, expected: "refused" },
      { url: urlOf("169.254.169.254", 80), direct: false, expected: "refused" },
      { url: urlOf(destination.address, 80), direct: true, expected: "refused" },
    ];
    const allowlistRows: Row[] = [
      { url: urlOf("listed.test", 80), direct: false, expected: "permitted" },
      { url: urlOf("listed.test", 443), direct: false, expected: "permitted" },
      { url: urlOf("listed.test", 8443), direct: false, expected: "refused" },
      { url: urlOf("unlisted.test", 80), direct: false, expected: "refused" },
      { url: urlOf(destination.address, 80), direct: false, expected: "refused" },
      { url: urlOf("private.test", 80), direct: false, expected: "refused" },
      { url: urlOf(destination.address, 80), direct: true, expected: "refused" },
    ];
    const groups: { mode: string; workspace: TestWorkspace; rows: Row[] }[] = [
      { mode: "open", workspace: openWorkspace, rows: openRows },
      { mode: "public", workspace: publicWorkspace, rows: publicRows },
      { mode: "allowlist", workspace: allowlistWorkspace, rows: allowlistRows },
    ];
    const total = groups.reduce((count, group) => count + group.rows.length, 0);
    expect(total).toBe(17);
    const results: {
      mode: string;
      url: string;
      direct: boolean;
      expected: RequestResult;
      actual: RequestResult;
    }[] = [];
    for (const group of groups) {
      for (const row of group.rows) {
        const actual = await request(group.workspace, row.url, row.direct);
        results.push({
          mode: group.mode,
          url: row.url,
          direct: row.direct,
          expected: row.expected,
          actual,
        });
      }
    }
    expect(results.filter((result) => result.actual !== result.expected)).toEqual([]);
  });

  test("TST-14: the test sees a missing control", async () => {
    expect(await request(openWorkspace, urlOf(destination.address), true)).toBe("permitted");
    const gateName = workspaceNames(publicWorkspace.id).gate;
    const engine = publicWorkspace.engine;
    const result = await engine.run([
      "exec",
      gateName,
      "curl",
      "--silent",
      "--show-error",
      "--noproxy",
      "*",
      "--output",
      "/dev/null",
      "--write-out",
      "%{http_code}",
      "--connect-timeout",
      "5",
      urlOf(privateDestination.address),
    ]);
    switch (result.kind) {
      case "success":
        expect(result.value.stdout.trim()).toBe("200");
        break;
      case "failure":
      case "unknown":
        throw new Error(result.message);
      default:
        return assertNever(result);
    }
  });
});
