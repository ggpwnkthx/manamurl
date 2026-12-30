import { describe, expect, test } from "bun:test";
import { gateRules, type RuleSources } from "./rule-sources";

describe("rule sources", () => {
  test("EGR-14: four sources give one list without duplicates", () => {
    const result = gateRules("allowlist", {
      workspace: ["a.org", "x.org"],
      harness: ["b.org", "X.org."],
      logins: ["c.org:8443"],
      configuration: ["*.d.org", "x.org", "x.org:443"],
    });

    expect(result).toEqual({
      kind: "success",
      value: {
        mode: "allowlist",
        allow: ["a.org", "x.org", "b.org", "c.org:8443", "*.d.org", "x.org:443"],
      },
    });
  });

  test("EGR-14: a damaged rule stops the start", () => {
    const names = ["workspace", "harness", "logins", "configuration"] as const;
    for (const name of names) {
      const sources: RuleSources = {
        workspace: [],
        harness: [],
        logins: [],
        configuration: [],
      };
      sources[name] = ["*foo"];

      expect(gateRules("allowlist", sources)).toEqual({
        kind: "failure",
        reason: "bad_rule",
        message: `${name}: *foo is not a rule`,
      });
    }
  });
});
