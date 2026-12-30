import type { Socket } from "node:net";

// EGR-37: most bytes of one direction that wait in the destination socket.
const TUNNEL_BUFFER_BYTES = 1048576;

function copyDirection(source: Socket, target: Socket): void {
  let paused = false;
  source.on("data", (chunk: Buffer) => {
    if (target.destroyed || target.writableEnded) {
      return;
    }
    target.write(chunk);
    if (!paused && target.writableLength > TUNNEL_BUFFER_BYTES) {
      paused = true;
      source.pause();
      target.once("drain", () => {
        paused = false;
        if (!source.destroyed) {
          source.resume();
        }
      });
    }
  });
  source.once("end", () => {
    if (!target.destroyed && !target.writableEnded) {
      target.end();
    }
  });
  source.once("error", () => {
    target.destroy();
  });
  source.once("close", () => {
    if (!source.readableEnded) {
      target.destroy();
    }
  });
}

export function openTunnel(client: Socket, destination: Socket, first: Uint8Array): void {
  client.allowHalfOpen = true;
  destination.allowHalfOpen = true;
  copyDirection(client, destination);
  copyDirection(destination, client);
  if (first.length > 0 && !destination.destroyed && !destination.writableEnded) {
    destination.write(first);
  }
}
