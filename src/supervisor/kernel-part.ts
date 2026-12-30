import { parseKernelStatus } from "../shared/kernel-status";
import { failure } from "../shared/outcome";
import type { SupervisorPart } from "./supervisor";

export function kernelPart(read: () => Promise<string>): SupervisorPart {
  return {
    handlers: () => ({
      "supervisor.report": async () => {
        let text: string;
        try {
          text = await read();
        } catch {
          return failure("bad_status", "the kernel status could not be read");
        }
        return parseKernelStatus(text);
      },
    }),
  };
}
