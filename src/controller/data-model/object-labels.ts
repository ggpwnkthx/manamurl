import { z } from "zod";
import { failure, type Outcome, success } from "../../shared/outcome";

export type ProjectLabelValues = {
  mainBranch: string;
  publication: "ask" | "allow" | "deny";
  networkMode: "open" | "public" | "allowlist";
  allow: string[];
  ports: number[];
  pids: number;
  nested: boolean;
};

export type DiscoveryData = {
  workspaceId: string;
  workspaceName: string;
  branch: string;
  baseCommit: string;
  harness: string;
  projectId: string;
  projectName: string;
  source: string;
  role?: "independent" | "orchestrator" | "task";
  supervisorInstance?: string;
  values?: ProjectLabelValues;
};

const PROJECT_LABEL_VALUES_SCHEMA = z.strictObject({
  mainBranch: z.string(),
  publication: z.enum(["ask", "allow", "deny"]),
  networkMode: z.enum(["open", "public", "allowlist"]),
  allow: z.array(z.string()),
  ports: z.array(z.number()),
  pids: z.number(),
  nested: z.boolean(),
});

const DISCOVERY_SCHEMA = z.strictObject({
  workspaceId: z.string(),
  workspaceName: z.string(),
  branch: z.string(),
  baseCommit: z.string(),
  harness: z.string(),
  projectId: z.string(),
  projectName: z.string(),
  source: z.string(),
  role: z.enum(["independent", "orchestrator", "task"]).optional(),
  supervisorInstance: z
    .string()
    .refine((value) => {
      const length = [...value].length;
      return length >= 1 && length <= 128;
    })
    .optional(),
  values: PROJECT_LABEL_VALUES_SCHEMA.optional(),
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
  "role",
  "supervisorInstance",
  "values",
]);

function isAllowedSource(source: string): boolean {
  if (source.startsWith("/")) {
    return !source.includes("\0") && !source.includes("\n");
  }
  if (/^(?:https?|ssh|git):\/\/\S+$/.test(source)) {
    let url: URL;
    try {
      url = new URL(source);
    } catch {
      return false;
    }
    return url.username === "" && url.password === "";
  }
  return /^[^\s@]+@[^\s:]+:\S+$/.test(source);
}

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
  if (!isAllowedSource(parsed.data.source)) {
    return failure("bad_label", "the source address is not permitted");
  }
  return success({ "manamurl.config": JSON.stringify(parsed.data) });
}
