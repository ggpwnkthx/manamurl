import { describe, expect, test } from "bun:test";
import { decideDestination, type GateRules, parseRule, permitsAllowlist } from "./gate-rules";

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

describe("destination decisions", () => {
  test("EGR-12 EGR-13: each port from 1 to 65535 for two names", () => {
    const publicPorts = [
      22,
      80,
      443,
      ...Array.from({ length: 65535 - 1024 + 1 }, (_, i) => 1024 + i),
    ];
    const allowed = new Set(publicPorts);
    for (const name of ["example.org", "a.test"]) {
      for (let port = 1; port <= 65535; port += 1) {
        const expected: { permitted: true } | { permitted: false; reason: "port" } = allowed.has(
          port,
        )
          ? { permitted: true }
          : { permitted: false, reason: "port" };
        expect(decideDestination({ mode: "public" }, name, port)).toEqual(expected);
      }
    }
  });

  test("EGR-13: a port that is not a number in the range is refused", () => {
    const modes: GateRules[] = [{ mode: "public" }, { mode: "allowlist", allow: ["example.org"] }];
    for (const rules of modes) {
      for (const port of [0, 65536, -1, 1.5, Number.NaN]) {
        expect(decideDestination(rules, "example.org", port)).toEqual({
          permitted: false,
          reason: "port",
        });
      }
    }
  });
});
