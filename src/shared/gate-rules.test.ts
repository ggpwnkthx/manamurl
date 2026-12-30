import { describe, expect, test } from "bun:test";
import { parseRule, permitsAllowlist } from "./gate-rules";

const EXAMPLE_RULES = ["example.org", "*.example.org", "api.example.org:8443"];

describe("gate rules", () => {
  test("EGR-15 EGR-16 EGR-17 EGR-18 EGR-19 EGR-20: the table of the specification", () => {
    const table = [
      {
        name: "EXAMPLE.ORG.",
        permitted: [80, 443],
        refused: [8443],
      },
      {
        name: "a.b.example.org",
        permitted: [80, 443],
        refused: [8443],
      },
      {
        name: "api.example.org",
        permitted: [80, 443, 8443],
        refused: [8444],
      },
      {
        name: "badexample.org",
        permitted: [] as number[],
        refused: [80, 443],
      },
    ];

    expect(table).toHaveLength(4);
    for (const row of table) {
      for (const port of row.permitted) {
        expect(permitsAllowlist(EXAMPLE_RULES, row.name, port)).toBe(true);
      }
      for (const port of row.refused) {
        expect(permitsAllowlist(EXAMPLE_RULES, row.name, port)).toBe(false);
      }
    }

    expect(permitsAllowlist(EXAMPLE_RULES, "EXAMPLE.org.", 443)).toBe(true);
  });

  test("EGR-17 EGR-18: one rule alone", () => {
    expect(permitsAllowlist(["example.org"], "a.example.org", 80)).toBe(false);
    expect(permitsAllowlist(["*.example.org"], "example.org", 80)).toBe(false);
    expect(permitsAllowlist(["*.example.org"], "badexample.org", 80)).toBe(false);
  });

  test("EGR-20: a rule with a port permits only that port", () => {
    expect(permitsAllowlist(["api.example.org:8443"], "api.example.org", 443)).toBe(false);
    expect(permitsAllowlist(["api.example.org:8443"], "api.example.org", 8444)).toBe(false);
    expect(permitsAllowlist(["api.example.org:8443"], "a.api.example.org", 8443)).toBe(false);
  });

  test("EGR-15: a damaged rule permits nothing", () => {
    const damaged = ["*", "*.", "a b", "x:0", "x:70000", "x:1:2", ""];
    for (const text of damaged) {
      const result = parseRule(text);
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("bad_rule");
      }
      expect(permitsAllowlist([text], "x", 80)).toBe(false);
      expect(permitsAllowlist([text], "a.x", 443)).toBe(false);
    }
    expect(permitsAllowlist([], "x", 80)).toBe(false);
    expect(permitsAllowlist([], "a.x", 443)).toBe(false);
  });
});
