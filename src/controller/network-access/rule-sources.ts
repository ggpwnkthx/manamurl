import { assertNever } from "../../shared/bug";
import { type GateRules, normalizeName, parseRule } from "../../shared/gate-rules";
import { failure, type Outcome, success } from "../../shared/outcome";

export type RuleSources = {
  workspace: string[];
  harness: string[];
  logins: string[];
  configuration: string[];
};

const SOURCE_ORDER = ["workspace", "harness", "logins", "configuration"] as const;

export function gateRules(
  mode: "public" | "allowlist",
  sources: RuleSources,
): Outcome<GateRules, "bad_rule"> {
  if (mode === "public") {
    return success({ mode: "public" });
  }

  const allow: string[] = [];
  const seen = new Set<string>();
  for (const sourceName of SOURCE_ORDER) {
    for (const text of sources[sourceName]) {
      const parsed = parseRule(text);
      switch (parsed.kind) {
        case "success": {
          const prefix = parsed.value.wildcard ? "*." : "";
          const name = `${prefix}${normalizeName(parsed.value.name)}`;
          const rule = parsed.value.port === undefined ? name : `${name}:${parsed.value.port}`;
          if (!seen.has(rule)) {
            seen.add(rule);
            allow.push(rule);
          }
          break;
        }
        case "failure":
          return failure("bad_rule", `${sourceName}: ${text} is not a rule`);
        case "unknown":
          return failure("bad_rule", `${sourceName}: ${text} is not a rule`);
        default:
          return assertNever(parsed);
      }
    }
  }
  return success({ mode: "allowlist", allow });
}
