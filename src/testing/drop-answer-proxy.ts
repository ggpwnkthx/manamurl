import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { Bug } from "../shared/bug";

export type DropAnswerProxy = {
  address: string;
  seen: { method: string; path: string; headers: Record<string, string> }[];
  dropNext(count: number): void;
  close(): Promise<void>;
};

const SKIPPED_REQUEST_HEADERS = new Set([
  "connection",
  "content-length",
  "host",
  "keep-alive",
  "transfer-encoding",
]);
const SKIPPED_RESPONSE_HEADERS = new Set(["connection", "content-length", "transfer-encoding"]);

function copyRequestHeaders(request: IncomingMessage): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(request.headers)) {
    if (value === undefined) {
      continue;
    }
    headers[name.toLowerCase()] = Array.isArray(value) ? value.join(", ") : value;
  }
  return headers;
}

async function readRequestBody(request: IncomingMessage): Promise<Uint8Array<ArrayBuffer>> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  const merged = Buffer.concat(chunks);
  const body = new Uint8Array(new ArrayBuffer(merged.byteLength));
  body.set(merged);
  return body;
}

function answerHeaders(answer: Response, length: number): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const [name, value] of answer.headers) {
    const lower = name.toLowerCase();
    if (SKIPPED_RESPONSE_HEADERS.has(lower)) {
      continue;
    }
    headers[lower] = value;
  }
  headers["content-length"] = String(length);
  return headers;
}

function closeServer(server: Server): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error !== undefined) {
        reject(error);
        return;
      }
      resolve();
    });
    server.closeAllConnections();
  });
}

export async function startDropAnswerProxy(
  target: string,
  mode: "before" | "middle",
): Promise<DropAnswerProxy> {
  const base = target.endsWith("/") ? target.slice(0, -1) : target;
  const seen: DropAnswerProxy["seen"] = [];
  let dropCount = 0;

  const server = createServer((request, response) => {
    void handle(request, response).catch(() => {
      if (!response.headersSent) {
        response.writeHead(502);
      }
      response.end();
    });
  });

  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const headers = copyRequestHeaders(request);
    seen.push({
      method: request.method ?? "",
      path: url.pathname,
      headers,
    });

    const body = await readRequestBody(request);
    const forward = new Headers();
    for (const [name, value] of Object.entries(headers)) {
      if (SKIPPED_REQUEST_HEADERS.has(name)) {
        continue;
      }
      forward.set(name, value);
    }
    const answer = await fetch(`${base}${request.url ?? "/"}`, {
      method: request.method ?? "GET",
      headers: forward,
      ...(body.byteLength === 0 ? {} : { body }),
      proxy: false,
    });
    const answerBody = new Uint8Array(await answer.arrayBuffer());

    if (dropCount > 0) {
      dropCount -= 1;
      if (mode === "before") {
        request.socket.destroy();
        return;
      }
      const half = Math.floor(answerBody.byteLength / 2);
      response.writeHead(answer.status, answerHeaders(answer, answerBody.byteLength));
      response.flushHeaders();
      if (half > 0) {
        response.write(answerBody.subarray(0, half), () => {
          response.socket?.destroy();
        });
      } else {
        response.socket?.destroy();
      }
      return;
    }

    const headersOut = answerHeaders(answer, answerBody.byteLength);
    headersOut.connection = "close";
    response.writeHead(answer.status, headersOut);
    response.end(answerBody);
  };

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error): void => {
      reject(error);
    };
    server.once("error", onError);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", onError);
      resolve();
    });
  });

  const address = server.address();
  if (address === null || typeof address === "string") {
    await closeServer(server);
    throw new Bug("The drop answer proxy did not get a port.");
  }

  return {
    address: `http://127.0.0.1:${address.port}`,
    seen,
    dropNext(count) {
      dropCount = count;
    },
    close() {
      return closeServer(server);
    },
  };
}
