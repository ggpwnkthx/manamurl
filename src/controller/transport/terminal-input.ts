import { z } from "zod";
import { assertNever } from "../../shared/bug";
import type { InputResult } from "../../shared/link/catalog";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import type { WorkspaceLink } from "./workspace-link";

const INPUT_UNKNOWN_TEXT = "It is not known if the terminal got the input. Look at the terminal.";
const SERVICE_TEXT_LIMIT = 64;

const inputResultSchema = z.object({
  written: z.enum(["all", "part", "none"]),
  submitted: z.boolean(),
});

function cleanServiceText(text: string): string {
  return stripControlCharacters(outsideText(text, "service")).slice(0, SERVICE_TEXT_LIMIT);
}

export async function typeIntoTerminal(
  link: WorkspaceLink,
  input: { terminal: string; generation: number; text: string; submit: boolean },
): Promise<Outcome<InputResult, "refused">> {
  const result = await link.request("term.type", input);
  switch (result.kind) {
    case "success": {
      const parsed = inputResultSchema.safeParse(result.value);
      if (!parsed.success) {
        return unknown("bad_answer", INPUT_UNKNOWN_TEXT);
      }
      return success(parsed.data);
    }
    case "failure":
      return failure("refused", cleanServiceText(result.message));
    case "unknown":
      return unknown(result.cause, INPUT_UNKNOWN_TEXT);
    default:
      return assertNever(result);
  }
}
