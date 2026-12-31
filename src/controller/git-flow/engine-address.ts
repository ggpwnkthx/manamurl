import { assertNever } from "../../shared/bug";
import type { EngineAccess } from "../engine-results/engine";
import { quoteCommand } from "../transport/quote";

function escapeWord(word: string): string {
  return word.replaceAll("%", "%%").replaceAll(" ", "% ");
}

export function engineAddress(
  engine: EngineAccess,
  args: readonly string[],
): { address: string; env: Record<string, string> } {
  switch (engine.route.kind) {
    case "local": {
      const words = [engine.program, ...args].map(escapeWord);
      return {
        address: `ext::${words.join(" ")}`,
        env: { ...(engine.route.env ?? {}) },
      };
    }
    case "shell": {
      const words = [...engine.route.prefix, quoteCommand([engine.program, ...args])].map(
        escapeWord,
      );
      return {
        address: `ext::${words.join(" ")}`,
        env: { ...(engine.route.env ?? {}) },
      };
    }
    case "ssh":
      // M3-S13-T02b sends this route through ssh. Until then git fails and no program starts.
      return {
        address: "ext::false",
        env: { ...(engine.route.env ?? {}) },
      };
    default:
      return assertNever(engine.route);
  }
}
