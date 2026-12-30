import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PRODUCT_VERSION } from "../../shared/version";
import { containerPrograms } from "./container-programs";

const decoder = new TextDecoder();

test("the program files have their paths and modes", async () => {
  const temporary = mkdtempSync(join(tmpdir(), "manamurl-container-programs-"));
  try {
    const programFile = join(temporary, "manamurl-container");
    writeFileSync(programFile, "x");
    const result = await containerPrograms(programFile);
    expect(result.kind).toBe("success");
    if (result.kind !== "success") {
      return;
    }
    expect(result.value.map((file) => file.path)).toEqual([
      "/opt/manamurl/bin/manamurl",
      "/opt/manamurl/version",
    ]);
    expect(result.value[0]?.mode).toBe(0o755);
    expect(result.value[1]?.mode).toBe(0o644);
    expect(decoder.decode(result.value[0]?.contents)).toBe("x");
    expect(decoder.decode(result.value[1]?.contents)).toBe(`${PRODUCT_VERSION}\n`);

    const absentFile = join(temporary, "absent");
    const absent = await containerPrograms(absentFile);
    expect(absent.kind).toBe("failure");
    if (absent.kind !== "failure") {
      return;
    }
    expect(absent.reason).toBe("not_built");
    expect(absent.message).toBe(`${absentFile} is absent: run bun run build`);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
