import { assertNever, Bug } from "../shared/bug";
import type { InputResult } from "../shared/link/catalog";
import type { Outcome } from "../shared/outcome";

export interface InputTarget {
  write(data: string): Outcome<true, "closed">;
  isRunning(): boolean;
}

function accepted(result: Outcome<true, "closed">): boolean {
  switch (result.kind) {
    case "success":
      return true;
    case "failure":
      return false;
    case "unknown":
      throw new Bug(result.message);
    default:
      return assertNever(result);
  }
}

export async function typeInput(
  terminal: InputTarget,
  text: string,
  submit: boolean,
): Promise<InputResult> {
  if (!terminal.isRunning()) {
    return { written: "none", submitted: false };
  }
  if (!accepted(terminal.write(text))) {
    return { written: "none", submitted: false };
  }
  if (!submit) {
    return { written: "all", submitted: false };
  }
  if (!accepted(terminal.write("\r"))) {
    return { written: "part", submitted: false };
  }
  return { written: "all", submitted: true };
}
