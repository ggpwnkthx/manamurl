import { readFileSync, writeFileSync } from "node:fs";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EngineAccess } from "../controller/engine-results/engine";
import { systemClock } from "../shared/clock";

const EXEC_ENGINE_SCRIPT = `#!/usr/bin/env bun
import { appendFileSync, existsSync, readFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";

const directory = import.meta.dir;
const args = process.argv.slice(2);
appendFileSync(join(directory, "calls.jsonl"), \`\${JSON.stringify(args)}\\n\`);

let lose: "before" | "after" | undefined;
const losePath = join(directory, "lose");
if (existsSync(losePath)) {
  const when = readFileSync(losePath, "utf8").trim();
  unlinkSync(losePath);
  if (when === "before" || when === "after") {
    lose = when;
  }
}
if (lose === "before") {
  process.exit(255);
}
if (args[0] !== "exec") {
  process.exit(125);
}
let index = 1;
while (index < args.length && (args[index] ?? "").startsWith("-")) {
  index += 1;
}
const container = args[index];
index += 1;
if (container === undefined) {
  process.exit(125);
}
const containers = JSON.parse(
  readFileSync(join(directory, "containers.json"), "utf8"),
) as Record<string, Record<string, string>>;
const mapping = containers[container];
if (mapping === undefined) {
  process.exit(125);
}
const entries = Object.entries(mapping).sort((a, b) => b[0].length - a[0].length);
const command = args.slice(index).map((argument) => {
  for (const [mapped, real] of entries) {
    if (argument.startsWith(mapped)) {
      return real + argument.slice(mapped.length);
    }
  }
  return argument;
});
if (command.length === 0) {
  process.exit(125);
}
const child = Bun.spawn(command, {
  stdin: "inherit",
  stdout: "inherit",
  stderr: lose === "after" ? "ignore" : "inherit",
  env: process.env,
});
const code = await child.exited;
if (lose === "after") {
  process.exit(255);
}
process.exit(code);
`;

export async function makeExecEngine(containers: Record<string, Record<string, string>>): Promise<{
  engine: EngineAccess;
  calls(): string[][];
  loseNext(when: "before" | "after"): void;
  remove(): Promise<void>;
}> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-exec-engine-"));
  const scriptPath = join(directory, "exec-engine.ts");
  const callsPath = join(directory, "calls.jsonl");
  await writeFile(scriptPath, EXEC_ENGINE_SCRIPT);
  await chmod(scriptPath, 0o755);
  await writeFile(join(directory, "containers.json"), JSON.stringify(containers));

  const engine: EngineAccess = {
    kind: "podman",
    program: scriptPath,
    route: { kind: "local" },
    clock: systemClock,
  };

  return {
    engine,
    calls(): string[][] {
      let contents: string;
      try {
        contents = readFileSync(callsPath, "utf8");
      } catch {
        return [];
      }
      return contents
        .split("\n")
        .filter((line) => line !== "")
        .map((line) => JSON.parse(line) as string[]);
    },
    loseNext(when: "before" | "after"): void {
      writeFileSync(join(directory, "lose"), when);
    },
    async remove(): Promise<void> {
      await rm(directory, { recursive: true, force: true });
    },
  };
}
