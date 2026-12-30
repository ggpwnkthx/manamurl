import { assertNever } from "../shared/bug";
import { failure, type Outcome, success } from "../shared/outcome";

export async function withUndoPoint<T>(
  lossConfirmed: boolean,
  makeUndoPoint: () => Promise<Outcome<string>>,
  change: () => Promise<Outcome<T>>,
): Promise<Outcome<{ undoPoint: string | null; result: T }, string>> {
  let undoPoint: string | null = null;
  const made = await makeUndoPoint();
  switch (made.kind) {
    case "success":
      undoPoint = made.value;
      break;
    case "failure":
    case "unknown":
      if (!lossConfirmed) {
        return failure("no_undo_point", `no undo point could be made: ${made.message}`);
      }
      break;
    default:
      return assertNever(made);
  }

  const changed = await change();
  switch (changed.kind) {
    case "success":
      return success({ undoPoint, result: changed.value });
    case "failure":
      return changed;
    case "unknown":
      return changed;
    default:
      return assertNever(changed);
  }
}
