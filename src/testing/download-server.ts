import { makeTar } from "../shared/tar";
import type { TestCertificate } from "./certificates";

export type ServerMode =
  | { kind: "normal" }
  | { kind: "status"; status: number }
  | { kind: "change_one_byte"; path: string }
  | { kind: "stop_after"; path: string; bytes: number };

export type DownloadServer = {
  url: string;
  serve(path: string, body: Uint8Array, headers?: Record<string, string>): void;
  remove(path: string): void;
  requests(): { path: string; authorization?: string }[];
  setMode(mode: ServerMode): void;
  stop(): Promise<void>;
};

type Answer = {
  body: Uint8Array<ArrayBuffer>;
  headers: Record<string, string> | undefined;
};

const encoder = new TextEncoder();

function copyBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

export async function startDownloadServer(options?: {
  tls?: TestCertificate;
}): Promise<DownloadServer> {
  const answers = new Map<string, Answer>();
  const recorded: { path: string; authorization?: string }[] = [];
  let mode: ServerMode = { kind: "normal" };

  const tls =
    options?.tls === undefined
      ? {}
      : { tls: { cert: options.tls.certificate, key: options.tls.key } };

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    ...tls,
    fetch(request) {
      const path = new URL(request.url).pathname;
      const authorization = request.headers.get("authorization");
      const entry: { path: string; authorization?: string } = { path };
      if (authorization !== null) {
        entry.authorization = authorization;
      }
      recorded.push(entry);

      if (mode.kind === "status") {
        return new Response(null, { status: mode.status });
      }

      const answer = answers.get(path);
      if (answer === undefined) {
        return new Response("not found", { status: 404 });
      }
      const headers = answer.headers === undefined ? new Headers() : new Headers(answer.headers);

      if (mode.kind === "change_one_byte" && mode.path === path) {
        const body = answer.body.slice();
        if (body.byteLength > 0) {
          const index = body.byteLength - 1;
          body[index] = (body[index] ?? 0) ^ 1;
        }
        return new Response(body, { status: 200, headers });
      }

      if (mode.kind === "stop_after" && mode.path === path) {
        const chunk = answer.body.slice(0, mode.bytes);
        let sent = false;
        const stream = new ReadableStream<Uint8Array>({
          async pull(controller) {
            if (!sent) {
              sent = true;
              if (chunk.byteLength > 0) {
                controller.enqueue(chunk);
              }
              return;
            }
            await Bun.sleep(0);
            controller.error(new Error("connection broken"));
          },
        });
        return new Response(stream, { status: 200, headers });
      }

      return new Response(answer.body, { status: 200, headers });
    },
  });

  return {
    url: server.url.origin,
    serve(path, body, headers) {
      answers.set(path, { body: copyBytes(body), headers });
    },
    remove(path) {
      answers.delete(path);
    },
    requests() {
      return [...recorded];
    },
    setMode(nextMode) {
      mode = nextMode;
    },
    async stop() {
      await server.stop(true);
    },
  };
}

export function servePackage(
  server: DownloadServer,
  name: string,
  version: string,
  files: Record<string, string>,
): { integrity: string } {
  const entries = Object.entries(files).map(([path, contents]) => ({
    path: `package/${path}`,
    mode: 0o755,
    contents: encoder.encode(contents),
  }));
  const archive = Bun.gzipSync(copyBytes(makeTar(entries)));
  const digest = new Bun.CryptoHasher("sha512").update(archive).digest("base64");
  const lastPart = name.slice(name.lastIndexOf("/") + 1);
  server.serve(`/${name}/-/${lastPart}-${version}.tgz`, archive);
  return { integrity: `sha512-${digest}` };
}
