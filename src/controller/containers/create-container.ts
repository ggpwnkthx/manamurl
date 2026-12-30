import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success, unknown } from "../../shared/outcome";
import { type ContainerSpec, renderCreateArgs, type SpecReason } from "./container-spec";
import type { HostEngine, HostEngineRefusal } from "./host-engine";
import { profileFor } from "./seccomp-profile";

export type CreateReason = SpecReason | HostEngineRefusal | "fact_not_known";

function runningState(item: unknown): boolean | undefined {
  if (typeof item !== "object" || item === null) {
    return undefined;
  }
  const state = (item as Record<string, unknown>).State;
  if (typeof state !== "object" || state === null) {
    return undefined;
  }
  const running = (state as Record<string, unknown>).Running;
  return typeof running === "boolean" ? running : undefined;
}

export async function createContainer(
  engine: HostEngine,
  spec: ContainerSpec,
): Promise<Outcome<{ name: string }, CreateReason>> {
  const args = renderCreateArgs(spec, engine.facts);
  switch (args.kind) {
    case "failure":
    case "unknown":
      return args;
    case "success": {
      const profile = profileFor(spec.role, engine.facts.architecture);
      switch (profile.kind) {
        case "failure":
        case "unknown":
          return profile;
        case "success": {
          const changed = await engine.change(args.value, JSON.stringify(profile.value));
          switch (changed.kind) {
            case "failure":
              return changed;
            case "success":
              return success({ name: spec.name });
            case "unknown": {
              const inspected = await engine.inspect("container", spec.name);
              switch (inspected.kind) {
                case "failure":
                case "unknown":
                  return inspected;
                case "success": {
                  if (inspected.value.found) {
                    return success({ name: spec.name });
                  }
                  return failure("refused", "the engine did not make the container");
                }
                default:
                  return assertNever(inspected);
              }
            }
            default:
              return assertNever(changed);
          }
        }
        default:
          return assertNever(profile);
      }
    }
    default:
      return assertNever(args);
  }
}

export async function startContainer(
  engine: HostEngine,
  name: string,
): Promise<Outcome<true, HostEngineRefusal>> {
  const changed = await engine.change(["start", name]);
  switch (changed.kind) {
    case "failure":
      return changed;
    case "success":
      return success(true);
    case "unknown": {
      const inspected = await engine.inspect("container", name);
      switch (inspected.kind) {
        case "failure":
        case "unknown":
          return inspected;
        case "success": {
          if (!inspected.value.found) {
            return failure("absent", `${name}: the engine has no such container`);
          }
          const running = runningState(inspected.value.item);
          if (running === true) {
            return success(true);
          }
          if (running === false) {
            return failure("refused", "the container does not run");
          }
          return unknown("bad_answer", `the inspect report of ${name} has no State.Running`);
        }
        default:
          return assertNever(inspected);
      }
    }
    default:
      return assertNever(changed);
  }
}
