import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import type { HostEngineFacts } from "./host-engine";

export function checkSeccompSupport(facts: HostEngineFacts): Outcome<true, "seccomp-absent"> {
  switch (facts.seccomp) {
    case "yes":
      return success(true);
    case "no":
      return failure(
        "seccomp-absent",
        "The host does not support seccomp. Use a kernel and an engine with seccomp, then examine the host again.",
      );
    case "not_known":
      return unknown(
        "no_answer",
        "It is not known if the host supports seccomp. Examine the host again.",
      );
  }
}
