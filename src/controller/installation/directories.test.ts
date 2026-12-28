import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { makeDirectories, pathInside, resolveDirectories } from "./directories";

test("INS-8: MANAMURL_HOME holds the three directories", () => {
  const dirs = resolveDirectories(
    {
      MANAMURL_HOME: "/x",
      XDG_CONFIG_HOME: "/config",
      XDG_STATE_HOME: "/state",
      XDG_DATA_HOME: "/data",
      XDG_RUNTIME_DIR: "/runtime",
    },
    "/home/person",
    "/tmp",
    1000,
  );

  expect(dirs.config).toBe("/x/config");
  expect(dirs.state).toBe("/x/state");
  expect(dirs.data).toBe("/x/data");
  expect(dirs.controlSockets).toBe("/runtime/manamurl");
});

test("INS-9: the XDG variables give the paths of table 1", () => {
  const withVariables = resolveDirectories(
    {
      XDG_CONFIG_HOME: "/cfg",
      XDG_STATE_HOME: "/st",
      XDG_DATA_HOME: "/dat",
    },
    "/home/person",
    "/tmp",
    1000,
  );

  expect(withVariables.config).toBe("/cfg/manamurl");
  expect(withVariables.state).toBe("/st/manamurl");
  expect(withVariables.data).toBe("/dat/manamurl");

  const defaults = resolveDirectories({}, "/home/person", "/tmp", 1000);
  expect(defaults.config).toBe("/home/person/.config/manamurl");
  expect(defaults.state).toBe("/home/person/.local/state/manamurl");
  expect(defaults.data).toBe("/home/person/.local/share/manamurl");

  const empty = resolveDirectories(
    { XDG_CONFIG_HOME: "", XDG_STATE_HOME: "", XDG_DATA_HOME: "" },
    "/home/person",
    "/tmp",
    1000,
  );
  expect(empty.config).toBe("/home/person/.config/manamurl");
  expect(empty.state).toBe("/home/person/.local/state/manamurl");
  expect(empty.data).toBe("/home/person/.local/share/manamurl");
});

test("INS-7: each directory that is made has the mode 0700", async () => {
  const base = mkdtempSync(join(tmpdir(), "manamurl-directories-"));
  try {
    const home = join(base, "home", "manamurl");
    const dirs = resolveDirectories({ MANAMURL_HOME: home }, base, join(base, "tmp"), 1000);
    const result = await makeDirectories(dirs);
    expect(result.kind).toBe("success");

    const modeOf = (path: string): number => statSync(path).mode & 0o777;
    expect(modeOf(dirs.config)).toBe(0o700);
    expect(modeOf(dirs.state)).toBe(0o700);
    expect(modeOf(dirs.data)).toBe(0o700);
    expect(modeOf(dirs.controlSockets)).toBe(0o700);
    expect(modeOf(home)).toBe(0o700);
    expect(modeOf(join(base, "tmp"))).toBe(0o700);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("INS-7: a file in the place of a directory is a failure", async () => {
  const base = mkdtempSync(join(tmpdir(), "manamurl-directories-"));
  try {
    const dirs = resolveDirectories(
      { MANAMURL_HOME: join(base, "manamurl") },
      base,
      join(base, "tmp"),
      1000,
    );
    mkdirSync(dirname(dirs.state), { recursive: true });
    writeFileSync(dirs.state, "keep this text");

    const result = await makeDirectories(dirs);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("not_a_directory");
    }
    expect(readFileSync(dirs.state, "utf8")).toBe("keep this text");
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("INS-10: pathInside refuses a path outside its base", () => {
  expect(pathInside("/a", "b", "c")).toEqual({ kind: "success", value: "/a/b/c" });

  const parent = pathInside("/a", "..", "b");
  expect(parent.kind).toBe("failure");
  if (parent.kind === "failure") {
    expect(parent.reason).toBe("outside");
    expect(parent.message).toBe("The path is outside /a.");
  }

  const absolute = pathInside("/a", "/etc/x");
  expect(absolute.kind).toBe("failure");
  if (absolute.kind === "failure") {
    expect(absolute.reason).toBe("outside");
    expect(absolute.message).toBe("The path is outside /a.");
  }
});
