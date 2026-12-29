import { join } from "node:path";

export type GitServer = {
  url(name: string): string;
  requests(): string[];
  hanging(): number;
  setMode(mode: "normal" | "cut" | "hang" | "refuse"): void;
  stop(): Promise<void>;
};

type Mode = "normal" | "cut" | "hang" | "refuse";

const PACKET_START = new TextEncoder().encode("001e# service=git-upload-pack\n0000");

function concatBytes(
  first: Uint8Array<ArrayBuffer>,
  second: Uint8Array<ArrayBuffer>,
): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(new ArrayBuffer(first.length + second.length));
  result.set(first, 0);
  result.set(second, first.length);
  return result;
}

async function runUploadPack(
  arguments_: string[],
  stdin: Uint8Array<ArrayBuffer> | undefined,
  protocol: string | null,
): Promise<{ stdout: Uint8Array<ArrayBuffer>; stderr: string; exitCode: number }> {
  const env: Record<string, string | undefined> = { ...process.env };
  if (protocol !== null) {
    env.GIT_PROTOCOL = protocol;
  }
  const child = Bun.spawn(["git", "upload-pack", ...arguments_], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    env,
  });
  if (stdin !== undefined) {
    child.stdin.write(stdin);
  }
  child.stdin.end();
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).arrayBuffer(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { stdout: new Uint8Array(stdout), stderr, exitCode };
}

export async function startGitServer(root: string): Promise<GitServer> {
  const recorded: string[] = [];
  let mode: Mode = "normal";
  let hangingCount = 0;
  const openHangs = new Map<ReadableStreamDefaultController<Uint8Array<ArrayBuffer>>, () => void>();

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    idleTimeout: 0,
    async fetch(request): Promise<Response> {
      const url = new URL(request.url);
      recorded.push(`${request.method} ${url.pathname}`);
      if (mode === "refuse") {
        return new Response(null, {
          status: 401,
          headers: { "WWW-Authenticate": 'Basic realm="test"' },
        });
      }

      const parts = url.pathname.split("/");
      const rawName = parts[1];
      if (rawName === undefined) {
        return new Response("not found", { status: 404 });
      }
      const repository = join(root, decodeURIComponent(rawName));
      const protocol = request.headers.get("Git-Protocol");

      if (
        request.method === "GET" &&
        parts.length === 4 &&
        parts[2] === "info" &&
        parts[3] === "refs"
      ) {
        const run = await runUploadPack(
          ["--stateless-rpc", "--advertise-refs", repository],
          undefined,
          protocol,
        );
        if (run.exitCode !== 0) {
          return new Response(run.stderr, { status: 500 });
        }
        return new Response(concatBytes(PACKET_START, run.stdout), {
          headers: { "Content-Type": "application/x-git-upload-pack-advertisement" },
        });
      }

      if (request.method === "POST" && parts.length === 3 && parts[2] === "git-upload-pack") {
        let body: Uint8Array<ArrayBuffer> = new Uint8Array(await request.arrayBuffer());
        if (request.headers.get("content-encoding")?.toLowerCase() === "gzip") {
          body = new Uint8Array(Bun.gunzipSync(body));
        }
        const command = new TextDecoder().decode(body);
        const isFetch = command.includes("command=fetch");
        const run = await runUploadPack(["--stateless-rpc", repository], body, protocol);
        if (run.exitCode !== 0 && !isFetch) {
          return new Response(run.stderr, { status: 500 });
        }
        const answer = run.stdout;

        if ((mode === "cut" || mode === "hang") && isFetch) {
          const half = answer.slice(0, Math.floor(answer.length / 2));
          if (mode === "cut") {
            let pulled = false;
            const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
              pull(controller) {
                if (!pulled) {
                  pulled = true;
                  if (half.length > 0) {
                    controller.enqueue(half);
                  }
                  return;
                }
                controller.error();
              },
            });
            return new Response(stream, {
              headers: { "Content-Type": "application/x-git-upload-pack-result" },
            });
          }

          hangingCount += 1;
          let released = false;
          let hangController: ReadableStreamDefaultController<Uint8Array<ArrayBuffer>> | undefined;
          let sent = false;
          const release = () => {
            if (released) {
              return;
            }
            released = true;
            hangingCount -= 1;
            if (hangController !== undefined) {
              openHangs.delete(hangController);
            }
          };
          const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
            start(controller) {
              hangController = controller;
              openHangs.set(controller, release);
            },
            pull(controller) {
              if (!sent) {
                sent = true;
                if (half.length > 0) {
                  controller.enqueue(half);
                }
                return;
              }
              return new Promise<void>(() => {});
            },
            cancel() {
              release();
            },
          });
          return new Response(stream, {
            headers: { "Content-Type": "application/x-git-upload-pack-result" },
          });
        }

        return new Response(answer, {
          headers: { "Content-Type": "application/x-git-upload-pack-result" },
        });
      }

      return new Response("not found", { status: 404 });
    },
  });

  const port = server.port;
  let stopPromise: Promise<void> | undefined;

  return {
    url(name: string): string {
      return `http://127.0.0.1:${port}/${encodeURIComponent(name)}`;
    },
    requests(): string[] {
      return [...recorded];
    },
    hanging(): number {
      return hangingCount;
    },
    setMode(next: Mode): void {
      mode = next;
    },
    stop(): Promise<void> {
      if (stopPromise === undefined) {
        stopPromise = (async () => {
          for (const [controller, release] of [...openHangs.entries()]) {
            release();
            controller.error();
          }
          await server.stop(true);
        })();
      }
      return stopPromise;
    },
  };
}
