import { failure, type Outcome, success } from "../../shared/outcome";
import type { HostFacts } from "../hosts/examination";

export type SubordinateRange = { first: number; count: number };

const WITH_USER_NAMESPACE: readonly SubordinateRange[] = [
  { first: 1, count: 58999 },
  { first: 59001, count: 6535 },
];

const WITHOUT_USER_NAMESPACE: readonly SubordinateRange[] = [{ first: 2000000000, count: 65536 }];

export function subordinateRanges(facts: HostFacts): Outcome<SubordinateRange[], "not_known"> {
  const rootless = facts.engine.rootless;
  const userNamespace = facts.engine.userNamespace;
  if ((rootless.known && rootless.value) || (userNamespace.known && userNamespace.value)) {
    return success([...WITH_USER_NAMESPACE]);
  }
  if (rootless.known && !rootless.value && userNamespace.known && !userNamespace.value) {
    return success([...WITHOUT_USER_NAMESPACE]);
  }
  return failure("not_known", "The user namespace of the engine is not known.");
}
