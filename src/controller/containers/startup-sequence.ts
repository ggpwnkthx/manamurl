import { assertNever } from "../../shared/bug";
import { failure, type Outcome, success } from "../../shared/outcome";
import type { ContainerRole } from "./container-spec";
import type { HostEngine } from "./host-engine";
import { checkProfileIdentity } from "./profile-identity";

export type AuditTarget = { name: string; role: ContainerRole };

export type Audit = (targets: AuditTarget[]) => Promise<Outcome<true, "audit_failed">>;

export type StartupStages = {
  create(): Promise<Outcome<AuditTarget[]>>;
  audit: Audit;
  checkout(): Promise<Outcome<true>>;
  startNestedEngine?: () => Promise<Outcome<AuditTarget[]>>;
  startAgent(): Promise<Outcome<true>>;
};

async function checkpoint(
  stages: StartupStages,
  targets: AuditTarget[],
): Promise<Outcome<true, "audit_failed">> {
  if (targets.length === 0 || !targets.some((target) => target.role === "workspace")) {
    return failure("audit_failed", "the list of containers has no main container");
  }
  return await stages.audit(targets);
}

export async function runStartup(stages: StartupStages): Promise<Outcome<true, string>> {
  const created = await stages.create();
  switch (created.kind) {
    case "failure":
    case "unknown":
      return created;
    case "success":
      break;
    default:
      return assertNever(created);
  }

  const firstAudit = await checkpoint(stages, created.value);
  switch (firstAudit.kind) {
    case "failure":
    case "unknown":
      return firstAudit;
    case "success":
      break;
    default:
      return assertNever(firstAudit);
  }

  const checkedOut = await stages.checkout();
  switch (checkedOut.kind) {
    case "failure":
    case "unknown":
      return checkedOut;
    case "success":
      break;
    default:
      return assertNever(checkedOut);
  }

  if (stages.startNestedEngine !== undefined) {
    const nested = await stages.startNestedEngine();
    switch (nested.kind) {
      case "failure":
      case "unknown":
        return nested;
      case "success":
        break;
      default:
        return assertNever(nested);
    }
    const secondAudit = await checkpoint(stages, [...created.value, ...nested.value]);
    switch (secondAudit.kind) {
      case "failure":
      case "unknown":
        return secondAudit;
      case "success":
        break;
      default:
        return assertNever(secondAudit);
    }
  }

  return await stages.startAgent();
}

export function basicAudit(engine: HostEngine): Audit {
  return async (targets) => {
    for (const target of targets) {
      const inspected = await engine.inspect("container", target.name);
      switch (inspected.kind) {
        case "failure":
          return failure("audit_failed", `${target.name}: ${inspected.message}`);
        case "unknown":
          return inspected;
        case "success": {
          if (!inspected.value.found) {
            return failure("audit_failed", `${target.name}: the engine has no such container`);
          }
          const identity = await checkProfileIdentity(engine, target.role, inspected.value.item);
          switch (identity.kind) {
            case "failure":
              return failure("audit_failed", `${target.name}: ${identity.message}`);
            case "unknown":
              return identity;
            case "success":
              break;
            default:
              return assertNever(identity);
          }
          break;
        }
        default:
          return assertNever(inspected);
      }
    }
    return success(true);
  };
}
