import { createConnection } from "node:net";
import { z } from "zod";
import type { ForwardChannel, ForwardSocket, ForwardTable } from "../shared/forward-channel";
import { failure, type Outcome, success } from "../shared/outcome";

const BAD_PARAMETERS_TEXT = "The parameters of tcp.open are not correct.";

const tcpOpenParametersSchema = z.object({
  channel: z.number().int().min(1).max(2_147_483_647),
  port: z.number().int().min(1).max(65535),
});

export function tcpOpenHandler(
  table: ForwardTable,
): (params: unknown) => Promise<Outcome<{ channel: number }, "bad_parameters" | "refused">> {
  return async (params: unknown) => {
    const parsed = tcpOpenParametersSchema.safeParse(params);
    if (!parsed.success) {
      return failure("bad_parameters", BAD_PARAMETERS_TEXT);
    }
    const { channel, port } = parsed.data;
    const reserved = table.reserve(channel);
    if (reserved.kind === "failure") {
      return failure("refused", reserved.message);
    }

    return new Promise<Outcome<{ channel: number }, "bad_parameters" | "refused">>((resolve) => {
      const socket = createConnection({ host: "127.0.0.1", port, allowHalfOpen: true });
      let settled = false;

      const onConnectError = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        table.release(channel);
        socket.destroy();
        resolve(failure("refused", `No server answers on port ${port}.`));
      };

      socket.once("error", onConnectError);
      socket.once("connect", () => {
        if (settled) {
          return;
        }
        settled = true;
        socket.off("error", onConnectError);
        const forwardSocket: ForwardSocket = {
          write(data: Uint8Array): boolean {
            return socket.write(data);
          },
          waiting(): number {
            return socket.writableLength;
          },
          onDrain(run: () => void): void {
            socket.once("drain", run);
          },
          end(): void {
            socket.end();
          },
          reset(): void {
            socket.resetAndDestroy();
          },
          pause(): void {
            socket.pause();
          },
          resume(): void {
            socket.resume();
          },
        };
        let forwardChannel: ForwardChannel;
        try {
          forwardChannel = table.open(channel, forwardSocket);
        } catch {
          socket.on("error", () => {});
          socket.destroy();
          resolve(failure("refused", "The link ended before the connection opened."));
          return;
        }
        socket.on("data", (chunk: Buffer) => {
          forwardChannel.fromSocket(new Uint8Array(chunk));
        });
        socket.on("end", () => {
          forwardChannel.socketEnded();
        });
        socket.on("error", () => {
          forwardChannel.socketBroke();
        });
        resolve(success({ channel }));
      });
    });
  };
}
