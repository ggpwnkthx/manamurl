export async function listenOnFreePort(): Promise<{
  port: number;
  close(): Promise<void>;
}> {
  const server = Bun.listen({
    hostname: "127.0.0.1",
    port: 0,
    socket: {
      data() {
        return;
      },
    },
  });
  return {
    port: server.port,
    async close() {
      server.stop(true);
    },
  };
}

export function isPublicAddress(url: string): boolean {
  if (!URL.canParse(url)) {
    return true;
  }
  const hostname = new URL(url).hostname;
  const host =
    hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
  return host !== "127.0.0.1" && host !== "::1" && host !== "localhost";
}
