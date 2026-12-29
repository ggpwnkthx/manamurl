import { expect, test } from "bun:test";
import { runProgram } from "../testing/run-program";
import { makeTar } from "./tar";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

async function runTar(args: readonly string[], stdin: string): Promise<string> {
  const result = await runProgram(["tar", ...args], { stdin });
  if (result.kind !== "success") {
    throw new Error(result.message);
  }
  expect(result.value.exitCode).toBe(0);
  return result.value.stdout;
}

test("TRN-6: a standard tar program reads the archive", async () => {
  const files = [
    { path: "a.txt", mode: 0o644, contents: encoder.encode("hello from a\n") },
    { path: "dir/run.sh", mode: 0o755, contents: encoder.encode("#!/bin/sh\necho hi\n") },
  ];
  const archive = makeTar(files);
  const again = makeTar(files);
  expect(Array.from(again)).toEqual(Array.from(archive));

  const archiveText = new TextDecoder().decode(archive);
  const listing = await runTar(["-tvf", "-"], archiveText);
  const lines = listing.split("\n").filter((line) => line.length > 0);
  const expected = [
    { path: "a.txt", mode: "-rw-r--r--" },
    { path: "dir/run.sh", mode: "-rwxr-xr-x" },
  ];
  for (const item of expected) {
    const line = lines.find((candidate) => candidate.endsWith(item.path));
    if (line === undefined) {
      throw new Error(`tar did not list ${item.path}`);
    }
    expect(line).toContain(item.mode);
  }

  for (const file of files) {
    const contents = await runTar(["-xOf", "-", file.path], archiveText);
    expect(contents).toBe(decoder.decode(file.contents));
  }
});
