import { expect, test } from "bun:test";
import { chmodSync, copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { programLoader, setProgramLoader } from "./program-loader";

const STANDARD =
  process.arch === "arm64" ? "/lib/ld-linux-aarch64.so.1" : "/lib64/ld-linux-x86-64.so.2";

test("a program with the loader of another place gets the loader of the image", () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-loader-"));
  try {
    const path = join(directory, "program");
    copyFileSync(process.execPath, path);
    chmodSync(path, 0o755);
    expect(setProgramLoader(path, "/absent/ld.so").kind).toBe("success");
    expect(programLoader(path)).toEqual({ kind: "success", value: "/absent/ld.so" });
    expect(() => Bun.spawnSync([path, "--version"])).toThrow();

    expect(setProgramLoader(path, STANDARD).kind).toBe("success");
    expect(programLoader(path)).toEqual({ kind: "success", value: STANDARD });
    const ran = Bun.spawnSync([path, "--version"]);
    expect(ran.exitCode).toBe(0);
    expect(ran.stdout.toString().trim()).toBe(Bun.version);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a loader path that does not fit changes nothing", () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-loader-"));
  try {
    const path = join(directory, "program");
    copyFileSync(process.execPath, path);
    const before = programLoader(path);
    const result = setProgramLoader(path, `/${"a".repeat(400)}`);
    expect(result.kind === "failure" ? result.reason : result.kind).toBe("loader_too_long");
    expect(programLoader(path)).toEqual(before);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("a file that is not a program gives a failure", () => {
  const directory = mkdtempSync(join(tmpdir(), "manamurl-loader-"));
  try {
    const path = join(directory, "text");
    writeFileSync(path, "text");
    const result = setProgramLoader(path, STANDARD);
    expect(result.kind === "failure" ? result.reason : result.kind).toBe("no_loader");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
