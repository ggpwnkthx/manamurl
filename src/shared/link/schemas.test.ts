import { describe, expect, test } from "bun:test";
import { LINK_CATALOG, notReady } from "./catalog";

const validParams: Record<string, Record<string, unknown>> = {
  hello: { protocols: [1], supports: [], needs: [] },
  ping: {},
  rename: { op: "a".repeat(32), name: "shop-fix" },
  "tcp.open": { channel: 1, port: 8000 },
  "supervisor.report": {},
  "supervisor.log": {},
  ownership: { owner: null },
  "term.open": {
    terminal: "shell-1",
    op: "a".repeat(32),
    argv: ["/bin/sh"],
    env: {},
    cwd: "/workspace",
    cols: 80,
    rows: 24,
  },
  "term.attach": { terminal: "shell-1", generation: 1, channel: 1 },
  "term.detach": { terminal: "shell-1", generation: 1, channel: 1 },
  "term.resize": { terminal: "shell-1", generation: 1, cols: 80, rows: 24 },
  "term.close": { terminal: "shell-1", op: "a".repeat(32) },
  "term.read": { terminal: "shell-1", lines: 100 },
  "term.state": { terminal: "shell-1" },
  "term.type": { terminal: "shell-1", generation: 1, text: "hello", submit: true },
  "fs.list": { path: "/workspace" },
  "fs.read": { path: "/workspace/notes.txt" },
  "fs.write": {
    op: "a".repeat(32),
    path: "/workspace/notes.txt",
    contents: "aGVsbG8=",
    saveVersion: "a".repeat(64),
  },
  "repo.init": {
    op: "a".repeat(32),
    branch: "manamurl/demo",
    base: "a".repeat(40),
    mainBranch: "main",
  },
  "engine.wait": {},
  "terminal.screen": {
    terminal: "shell-1",
    channel: 1,
    cols: 80,
    rows: 24,
    screen: "ready",
  },
  terminals: {
    instance: "a".repeat(32),
    revision: 0,
    changes: { set: {}, removed: [] },
  },
  ports: {
    instance: "a".repeat(32),
    revision: 0,
    changes: { set: {}, removed: [] },
  },
  agent: {
    instance: "a".repeat(32),
    revision: 0,
    changes: { set: {}, removed: [] },
  },
};

function entryFor(method: string) {
  const entry = LINK_CATALOG[method];
  if (entry === undefined) {
    throw new Error(`missing catalog entry: ${method}`);
  }
  return entry;
}

describe("link schemas", () => {
  test("LNK-12: an unknown optional field has no effect", () => {
    const ready = Object.entries(LINK_CATALOG)
      .filter(([, entry]) => entry.params !== notReady)
      .map(([method]) => method);
    expect(ready.length).toBe(24);

    for (const method of ready) {
      const entry = entryFor(method);
      const value = validParams[method];
      expect(value).toBeDefined();
      if (value === undefined) {
        continue;
      }
      if (typeof value === "object" && value !== null) {
        const plain = entry.params.parse(value);
        const withExtra = entry.params.parse({ ...value, zz: 1 });
        expect(withExtra).toEqual(plain);
      }
    }
  });

  test("LNK-12: a value outside its limits is refused", () => {
    const open = validParams["term.open"];
    if (open === undefined) {
      throw new Error("missing term.open sample");
    }
    expect(entryFor("term.open").params.safeParse({ ...open, argv: [] }).success).toBe(false);
    expect(entryFor("term.open").params.safeParse({ ...open, cols: 0 }).success).toBe(false);
    expect(entryFor("term.open").params.safeParse({ ...open, terminal: "A b" }).success).toBe(
      false,
    );
    expect(
      entryFor("term.read").params.safeParse({ terminal: "shell-1", lines: 2002 }).success,
    ).toBe(false);
    expect(
      entryFor("term.attach").params.safeParse({ terminal: "shell-1", generation: 1, channel: 0 })
        .success,
    ).toBe(false);
    expect(
      entryFor("hello").answer.safeParse({
        protocol: 1,
        revision: 0,
        supports: [],
        needs: [],
      }).success,
    ).toBe(false);
  });
});
