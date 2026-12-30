import { existsSync, readFileSync } from "node:fs";
import { failure, type Outcome, success } from "../../shared/outcome";
import { PRODUCT_VERSION } from "../../shared/version";
import type { ManamurlFiles } from "./workspace-image";

export const CONTAINER_PROGRAM_FILE = "manamurl-container";

const encoder = new TextEncoder();

export async function containerPrograms(
  programFile: string,
): Promise<Outcome<ManamurlFiles, "not_built">> {
  if (!existsSync(programFile)) {
    return failure("not_built", `${programFile} is absent: run bun run build`);
  }
  const program = new Uint8Array(readFileSync(programFile));
  return success([
    {
      path: "/opt/manamurl/bin/manamurl",
      mode: 0o755,
      contents: program,
    },
    {
      path: "/opt/manamurl/version",
      mode: 0o644,
      contents: encoder.encode(`${PRODUCT_VERSION}\n`),
    },
  ]);
}
