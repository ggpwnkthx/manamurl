import { expect, test } from "bun:test";
import { Bug } from "../../shared/bug";
import {
  configLabel,
  type DiscoveryData,
  repositoryLabels,
  workspaceLabels,
} from "./object-labels";
import { repositoryVolumeName, workspaceNames } from "./object-names";

const DISCOVERY: DiscoveryData = {
  workspaceId: "aaaaaa",
  workspaceName: "test-workspace",
  branch: "main",
  baseCommit: "0".repeat(40),
  harness: "test",
  projectId: "bbbbbb",
  projectName: "test-project",
  source: "https://host/x",
};

test("DAT-20: the labels of table 11 are complete for each object", () => {
  expect(
    workspaceLabels({ workspaceId: "aaaaaa", projectId: "bbbbbb", role: "workspace" }),
  ).toEqual({
    "manamurl.managed": "1",
    "manamurl.workspace": "aaaaaa",
    "manamurl.project": "bbbbbb",
    "manamurl.role": "workspace",
  });
  expect(workspaceLabels({ workspaceId: "aaaaaa", projectId: "bbbbbb" })).toEqual({
    "manamurl.managed": "1",
    "manamurl.workspace": "aaaaaa",
    "manamurl.project": "bbbbbb",
  });
  expect(repositoryLabels("bbbbbb")).toEqual({
    "manamurl.managed": "1",
    "manamurl.project": "bbbbbb",
  });
});

test("DAT-21: names come from identifiers only", () => {
  expect(workspaceNames("aaaaaa")).toEqual({
    main: "manamurl-aaaaaa",
    network: "manamurl-aaaaaa",
    gate: "manamurl-aaaaaa-gate",
    newGate: "manamurl-aaaaaa-gate-new",
    engine: "manamurl-aaaaaa-engine",
    codeVolume: "manamurl-aaaaaa-code",
    homeVolume: "manamurl-aaaaaa-home",
    engineVolume: "manamurl-aaaaaa-engine",
    ownerVolume: "manamurl-aaaaaa-owner",
  });
  expect(repositoryVolumeName("bbbbbb")).toBe("manamurl-repo-bbbbbb");
  expect(() => workspaceNames("Shop Fix")).toThrow(Bug);
});

test("DAT-22: the discovery data refuses a field for a secret", () => {
  for (const field of ["secret", "taskPrompt"] as const) {
    const result = configLabel({ ...DISCOVERY, [field]: "x" } as DiscoveryData);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("bad_label");
    }
  }
  const credential = configLabel({ ...DISCOVERY, source: "https://u:p@host/x" });
  expect(credential.kind).toBe("failure");
  if (credential.kind === "failure") {
    expect(credential.reason).toBe("bad_label");
  }
  const plain = configLabel({ ...DISCOVERY, source: "https://host/x" });
  expect(plain.kind).toBe("success");
});
