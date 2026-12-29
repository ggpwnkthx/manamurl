import { assertNever } from "../shared/bug";
import { failure, type Outcome, success } from "../shared/outcome";

export type ActionCaller = { kind: "person" } | { kind: "agent"; workspaceId: string };

export function onlyPerson(caller: ActionCaller, action: string): Outcome<true, "person_only"> {
  switch (caller.kind) {
    case "person":
      return success(true);
    case "agent":
      return failure("person_only", `Only a person can ${action}.`);
    default:
      return assertNever(caller);
  }
}
