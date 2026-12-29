import { assertNever } from "../../shared/bug";
import { type Known, known, notKnown } from "../../shared/known";
import { failure, type Outcome, success } from "../../shared/outcome";

export function imageAge(
  usedName: string | undefined,
  currentName: string,
  at: number,
): Known<"current" | "older"> {
  if (usedName === undefined) {
    return notKnown("the image of the workspace is not known");
  }
  if (usedName === currentName) {
    return known("current", at);
  }
  return known("older", at);
}

export type AgentActivity = "working" | "waiting" | "idle" | "ended" | "not_known";

export function mayMoveWithoutCommand(input: {
  newerImages: boolean;
  age: Known<"current" | "older">;
  activity: AgentActivity;
}): Outcome<true, "not_permitted_by_project" | "no_newer_image" | "agent_works" | "not_known"> {
  if (!input.newerImages) {
    return failure("not_permitted_by_project", "not permitted by project");
  }
  if (!input.age.known) {
    return failure("not_known", "not known");
  }
  if (input.age.value === "current") {
    return failure("no_newer_image", "no newer image");
  }
  switch (input.activity) {
    case "working":
    case "waiting":
      return failure("agent_works", "agent works");
    case "not_known":
      return failure("not_known", "not known");
    case "idle":
    case "ended":
      return success(true);
    default:
      return assertNever(input.activity);
  }
}
