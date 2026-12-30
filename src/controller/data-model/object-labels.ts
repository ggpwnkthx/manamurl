import { z } from "zod";
import { failure, type Outcome, success } from "../../shared/outcome";

export type DiscoveryData = {
  workspaceId: string;
  workspaceName: string;
  branch: string;
  baseCommit: string;
  harness: string;
  projectId: string;
  projectName: string;
  source: string;
};

const DISCOVERY_SCHEMA = z.strictObject({
  workspaceId: z.string(),
  workspaceName: z.string(),
  branch: z.string(),
  baseCommit: z.string(),
  harness: z.string(),
  projectId: z.string(),
  projectName: z.string(),
  source: z.string(),
});

const DISCOVERY_FIELDS = new Set([
  "workspaceId",
  "workspaceName",
  "branch",
  "baseCommit",
  "harness",
  "projectId",
  "projectName",
  "source",
]);

export function workspaceLabels(input: {
  workspaceId: string;
  projectId: string;
  role?: "workspace" | "engine" | "egress" | "helper";
}): Record<string, string> {
  return {
    "manamurl.managed": "1",
    "manamurl.workspace": input.workspaceId,
    "manamurl.project": input.projectId,
    ...(input.role === undefined ? {} : { "manamurl.role": input.role }),
  };
}

export function networkLabels(input: {
  workspaceId: string;
  projectId: string;
  subnet: string;
}): Record<string, string> {
  return {
    ...workspaceLabels({ workspaceId: input.workspaceId, projectId: input.projectId }),
    "manamurl.subnet": input.subnet,
  };
}

export function repositoryLabels(projectId: string): Record<string, string> {
  return {
    "manamurl.managed": "1",
    "manamurl.project": projectId,
  };
}

export function configLabel(data: DiscoveryData): Outcome<Record<string, string>, "bad_label"> {
  for (const field of Object.keys(data)) {
    if (!DISCOVERY_FIELDS.has(field)) {
      return failure("bad_label", `${field}: unexpected field in discovery data`);
    }
  }
  const parsed = DISCOVERY_SCHEMA.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return failure("bad_label", issue?.message ?? "the discovery data is not valid");
  }
  let source: URL;
  try {
    source = new URL(parsed.data.source);
  } catch {
    return failure("bad_label", "the source address is not a URL");
  }
  if (source.username !== "" || source.password !== "") {
    return failure("bad_label", "the source address has a credential");
  }
  return success({ "manamurl.config": JSON.stringify(parsed.data) });
}
