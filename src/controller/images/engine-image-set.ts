import { assertNever } from "../../shared/bug";
import { type Outcome, success } from "../../shared/outcome";
import type { EngineAccess } from "../engine-results/engine";
import type { HostFacts } from "../hosts/examination";
import { subordinateRanges } from "../nested-engine/subordinate-ids";
import type { BuildSettings } from "./base-image";
import { engineImageDefinition } from "./engine-image";
import type { BuildRefusal, ImageBuilder } from "./image-builder";

export async function ensureEngineImage(
  builder: ImageBuilder,
  request: {
    hostId: string;
    engine: EngineAccess;
    settings: BuildSettings;
    facts: HostFacts;
    signal?: AbortSignal;
  },
): Promise<Outcome<string, BuildRefusal | "not_known">> {
  const ranges = subordinateRanges(request.facts);
  switch (ranges.kind) {
    case "failure":
      return ranges;
    case "unknown":
      return ranges;
    case "success": {
      const definition = engineImageDefinition(request.settings, ranges.value);
      const result = await builder.ensure({
        hostId: request.hostId,
        engine: request.engine,
        definition,
        ...(request.signal === undefined ? {} : { signal: request.signal }),
      });
      switch (result.kind) {
        case "success":
          return success(result.value.name);
        case "failure":
          return result;
        case "unknown":
          return result;
        default:
          return assertNever(result);
      }
    }
    default:
      return assertNever(ranges);
  }
}
