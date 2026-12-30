import { createServer, type Server, type Socket } from "node:net";
import type { Clock } from "../../shared/clock";
import { decideDestination, type GateRules } from "../../shared/gate-rules";
import { failure, type Outcome, success } from "../../shared/outcome";
import { outsideText, stripControlCharacters } from "../../shared/outside-text";
import { checkAddress } from "./addresses";

const HEAD_LIMIT_BYTES = 65536;
const HEAD_LIMIT_MS = 30_000;
const CONNECT_LIMIT_MS = 10_000;

const BAD_REQUEST_RESPONSE =
  "HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n";
const FORBIDDEN_RESPONSE =
  "HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n";
const NOT_IMPLEMENTED_RESPONSE =
  "HTTP/1.1 501 Not Implemented\r\nConnection: close\r\nContent-Length: 0\r\n\r\n";
const BAD_GATEWAY_RESPONSE =
  "HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n";
const ESTABLISHED_RESPONSE = "HTTP/1.1 200 Connection Established\r\n\r\n";

export type GateLogLine = {
  time: number;
  destination: string;
  reason: "port" | "no_rule" | "private" | "invalid";
};

export type ProxyServer = {
  listen(address: string, port: number): Promise<Outcome<{ port: number }, "address_in_use">>;
  close(): Promise<void>;
};

type ProxyDeps = {
  rules: GateRules;
  resolve: (name: string) => Promise<Outcome<string[]>>;
  connect: (address: string, port: number) => Promise<Outcome<Socket>>;
  log: (line: GateLogLine) => void;
  clock: Clock;
};

type Destination = { host: string; port: number };

function parseDestination(text: string | undefined): Destination | undefined {
  if (text === undefined || text.length === 0) {
    return undefined;
  }
  let host: string;
  let portText: string;
  if (text.startsWith("[")) {
    const close = text.indexOf("]");
    if (close === -1 || text[close + 1] !== ":") {
      return undefined;
    }
    host = text.slice(1, close);
    portText = text.slice(close + 2);
  } else {
    const colon = text.lastIndexOf(":");
    if (colon === -1) {
      return undefined;
    }
    host = text.slice(0, colon);
    if (host.includes(":")) {
      return undefined;
    }
    portText = text.slice(colon + 1);
  }
  if (host.length === 0 || !/^\d+$/.test(portText)) {
    return undefined;
  }
  const port = Number(portText);
  if (!Number.isInteger(port)) {
    return undefined;
  }
  return { host, port };
}

function isNumericHost(host: string): boolean {
  if (host.includes(":")) {
    return true;
  }
  return /^\d+(?:\.\d+){3}$/.test(host);
}

function limitOutcome<T>(
  promise: Promise<Outcome<T>>,
  clock: Clock,
  onLateSuccess?: (value: T) => void,
): Promise<Outcome<T> | "timeout"> {
  return new Promise((resolveWait) => {
    let settled = false;
    const cancel = clock.after(CONNECT_LIMIT_MS, () => {
      if (settled) {
        return;
      }
      settled = true;
      resolveWait("timeout");
    });
    void promise.then((result) => {
      if (settled) {
        if (result.kind === "success") {
          onLateSuccess?.(result.value);
        }
        return;
      }
      settled = true;
      cancel();
      resolveWait(result);
    });
  });
}

export function startProxy(deps: ProxyDeps): ProxyServer {
  const servers = new Set<Server>();
  const sockets = new Set<Socket>();

  const logRefusal = (host: string, port: number, reason: GateLogLine["reason"]) => {
    const cleanHost = stripControlCharacters(outsideText(host, "agent"));
    deps.log({ time: deps.clock.now(), destination: `${cleanHost}:${port}`, reason });
  };

  const handleClient = (client: Socket) => {
    let received = Buffer.alloc(0);
    let headDone = false;
    let finished = false;
    let activeDestination: Socket | undefined;
    let pending: Buffer[] = [];
    let headTimer: (() => void) | undefined;

    const clearHeadTimer = () => {
      if (headTimer !== undefined) {
        headTimer();
        headTimer = undefined;
      }
    };

    const respond = (response: string) => {
      if (finished) {
        return;
      }
      finished = true;
      clearHeadTimer();
      if (!client.destroyed) {
        client.end(response);
      }
    };

    headTimer = deps.clock.after(HEAD_LIMIT_MS, () => {
      headTimer = undefined;
      if (!headDone) {
        headDone = true;
        respond(BAD_REQUEST_RESPONSE);
      }
    });

    client.once("close", () => {
      clearHeadTimer();
      activeDestination?.destroy();
    });
    client.once("error", () => {
      clearHeadTimer();
      activeDestination?.destroy();
      client.destroy();
    });

    const handleHead = async (headText: string) => {
      const firstLine = headText.split("\r\n")[0] ?? "";
      const parts = firstLine.split(" ");
      const method = parts[0];
      const target = parts[1];

      if (method !== "CONNECT") {
        respond(NOT_IMPLEMENTED_RESPONSE);
        return;
      }
      const destination = parseDestination(target);
      if (destination === undefined) {
        respond(BAD_REQUEST_RESPONSE);
        return;
      }
      const decision = decideDestination(deps.rules, destination.host, destination.port);
      if (!decision.permitted) {
        logRefusal(destination.host, destination.port, decision.reason);
        respond(FORBIDDEN_RESPONSE);
        return;
      }

      let selectedAddress: string;
      if (isNumericHost(destination.host)) {
        const checked = checkAddress(destination.host);
        if (!checked.ok) {
          logRefusal(destination.host, destination.port, checked.reason);
          respond(FORBIDDEN_RESPONSE);
          return;
        }
        selectedAddress = destination.host;
      } else {
        const resolved = await limitOutcome(deps.resolve(destination.host), deps.clock);
        if (resolved === "timeout" || resolved.kind !== "success") {
          respond(BAD_GATEWAY_RESPONSE);
          return;
        }
        let firstReason: "private" | "invalid" | undefined;
        let found: string | undefined;
        for (const address of resolved.value) {
          const checked = checkAddress(address);
          if (checked.ok) {
            found = address;
            break;
          }
          if (firstReason === undefined) {
            firstReason = checked.reason;
          }
        }
        if (found === undefined) {
          const reason = firstReason ?? "private";
          logRefusal(destination.host, destination.port, reason);
          respond(FORBIDDEN_RESPONSE);
          return;
        }
        selectedAddress = found;
      }

      const connected = await limitOutcome(
        deps.connect(selectedAddress, destination.port),
        deps.clock,
        (socket) => socket.destroy(),
      );
      if (connected === "timeout" || connected.kind !== "success") {
        respond(BAD_GATEWAY_RESPONSE);
        return;
      }
      const remote = connected.value;
      if (finished || client.destroyed) {
        remote.destroy();
        return;
      }
      sockets.add(remote);
      remote.once("close", () => {
        sockets.delete(remote);
      });
      remote.once("error", () => {
        if (!client.destroyed) {
          client.destroy();
        }
      });
      remote.on("data", (chunk: Buffer) => {
        if (!client.destroyed) {
          client.write(chunk);
        }
      });
      remote.once("end", () => {
        if (!client.destroyed) {
          client.end();
        }
      });

      clearHeadTimer();
      client.write(ESTABLISHED_RESPONSE);
      for (const chunk of pending) {
        remote.write(chunk);
      }
      pending = [];
      activeDestination = remote;
    };

    client.on("data", (chunk: Buffer) => {
      if (finished) {
        return;
      }
      if (headDone) {
        if (activeDestination !== undefined) {
          activeDestination.write(chunk);
        } else {
          pending.push(chunk);
        }
        return;
      }
      received = Buffer.concat([received, chunk]);
      if (received.length > HEAD_LIMIT_BYTES) {
        headDone = true;
        respond(BAD_REQUEST_RESPONSE);
        return;
      }
      const headEnd = received.indexOf("\r\n\r\n");
      if (headEnd === -1) {
        return;
      }
      headDone = true;
      clearHeadTimer();
      const headText = received.subarray(0, headEnd).toString("utf8");
      const rest = received.subarray(headEnd + 4);
      received = Buffer.alloc(0);
      if (rest.length > 0) {
        pending.push(rest);
      }
      void handleHead(headText);
    });
  };

  return {
    listen(address: string, port: number) {
      return new Promise<Outcome<{ port: number }, "address_in_use">>((resolveListen) => {
        const server = createServer((client) => {
          sockets.add(client);
          client.once("close", () => sockets.delete(client));
          handleClient(client);
        });
        servers.add(server);
        let settled = false;
        const onError = () => {
          if (settled) {
            return;
          }
          settled = true;
          server.removeListener("listening", onListening);
          servers.delete(server);
          resolveListen(failure("address_in_use", `the gate address ${address} is in use`));
        };
        const onListening = () => {
          if (settled) {
            return;
          }
          settled = true;
          const bound = server.address();
          const boundPort = typeof bound === "object" && bound !== null ? bound.port : port;
          resolveListen(success({ port: boundPort }));
        };
        server.once("error", onError);
        server.once("listening", onListening);
        server.listen({ host: address, port });
      });
    },
    async close() {
      const serverList = [...servers];
      servers.clear();
      const socketList = [...sockets];
      sockets.clear();
      for (const socket of socketList) {
        socket.destroy();
      }
      await Promise.all(
        serverList.map(
          (server) =>
            new Promise<void>((resolveClose) => {
              server.close(() => resolveClose());
            }),
        ),
      );
    },
  };
}
