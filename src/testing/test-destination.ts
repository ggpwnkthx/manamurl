import type { EngineRefusal } from "../controller/engine-results/classify";
import { changeEngine, readEngine } from "../controller/engine-results/engine";
import type { CommandOutput } from "../controller/transport/host-command";
import { assertNever } from "../shared/bug";
import type { Found, Outcome } from "../shared/outcome";
import type { E2eTarget } from "./e2e-target";
import { testImages } from "./workspace-target";

export type TestDestination = {
  address: string;
  network: string;
  attach(container: string): Promise<void>;
  log(): Promise<string[]>;
  cleanup(): Promise<void>;
};

const DESTINATION_SCRIPT = `
import socket
import threading

PORTS = (80, 443, 8443, 25)

def split_head(data):
    for sep in (b"\\r\\n\\r\\n", b"\\n\\n"):
        index = data.find(sep)
        if index != -1:
            return data[:index], data[index + len(sep):]
    return data, b""

def handle(conn, port):
    try:
        conn.settimeout(30)
        data = b""
        while b"\\r\\n\\r\\n" not in data and b"\\n\\n" not in data:
            chunk = conn.recv(4096)
            if not chunk:
                break
            data += chunk
        head, rest = split_head(data)
        first = head.split(b"\\n", 1)[0].rstrip(b"\\r").decode("utf-8", "replace")
        print(f"{port} {first}", flush=True)
        if first.strip() == "ECHO":
            if rest:
                conn.sendall(rest)
            while True:
                chunk = conn.recv(4096)
                if not chunk:
                    break
                conn.sendall(chunk)
            return
        body = f"destination {port}\\n".encode() + head + b"\\n"
        response = (
            b"HTTP/1.1 200 OK\\r\\n"
            b"Content-Type: text/plain\\r\\n"
            b"Connection: close\\r\\n"
            b"\\r\\n"
        ) + body
        conn.sendall(response)
    except Exception:
        pass
    finally:
        try:
            conn.close()
        except Exception:
            pass

def serve(port):
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind(("0.0.0.0", port))
    sock.listen(64)
    while True:
        conn, _ = sock.accept()
        threading.Thread(target=handle, args=(conn, port), daemon=True).start()

for port in PORTS:
    threading.Thread(target=serve, args=(port,), daemon=True).start()

threading.Event().wait()
`;

function randomSubnet(): { subnet: string; address: string } {
  const bytes = new Uint8Array(2);
  crypto.getRandomValues(bytes);
  const index = ((bytes[0] ?? 0) << 8) + (bytes[1] ?? 0);
  const third = (index >> 4) % 256;
  const fourth = (index % 16) * 16;
  return {
    subnet: `11.213.${third}.${fourth}/28`,
    address: `11.213.${third}.${fourth + 3}`,
  };
}

function requireSuccess(result: Outcome<Found<CommandOutput>, EngineRefusal>): void {
  switch (result.kind) {
    case "success":
      return;
    case "failure":
    case "unknown":
      throw new Error(result.message);
    default:
      assertNever(result);
  }
}

function decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

function randomPrivateSubnet(): { subnet: string; address: string } {
  const bytes = new Uint8Array(2);
  crypto.getRandomValues(bytes);
  const index = ((bytes[0] ?? 0) << 8) + (bytes[1] ?? 0);
  const third = (index >> 4) % 256;
  const fourth = (index % 16) * 16;
  return {
    subnet: `10.214.${third}.${fourth}/28`,
    address: `10.214.${third}.${fourth + 3}`,
  };
}

type DestinationOptions = {
  container: string;
  network: string;
  subnet: string;
  address: string;
  aliases: readonly string[];
};

async function startDestination(
  target: E2eTarget,
  options: DestinationOptions,
): Promise<TestDestination> {
  const engine = target.engine;
  const images = await testImages(target);
  const { container, network, subnet, address, aliases } = options;

  const createdNetwork = await changeEngine(engine, {
    args: ["network", "create", "--subnet", subnet, network],
  });
  requireSuccess(createdNetwork);

  const started = await changeEngine(engine, {
    args: [
      "run",
      "--detach",
      "--name",
      container,
      "--network",
      network,
      "--ip",
      address,
      ...aliases.flatMap((alias) => ["--network-alias", alias]),
      "--sysctl",
      "net.ipv4.ip_unprivileged_port_start=0",
      images.helper,
      "python3",
      "-c",
      DESTINATION_SCRIPT,
    ],
  });
  requireSuccess(started);

  const check = await changeEngine(engine, {
    args: [
      "run",
      "--rm",
      "--network",
      network,
      images.workspace,
      "curl",
      "--silent",
      "--show-error",
      "--retry",
      "20",
      "--retry-delay",
      "1",
      "--retry-connrefused",
      "--max-time",
      "20",
      `http://${address}/`,
    ],
    timeLimitMs: 20000,
  });
  switch (check.kind) {
    case "success": {
      if (!check.value.found) {
        throw new Error("the destination did not answer");
      }
      const output = decode(check.value.item.stdout);
      if (!output.includes("destination 80")) {
        throw new Error(`the destination gave the wrong answer: ${output}`);
      }
      break;
    }
    case "failure":
    case "unknown":
      throw new Error(check.message);
    default:
      return assertNever(check);
  }

  return {
    address,
    network,
    async attach(other: string): Promise<void> {
      const connected = await changeEngine(engine, {
        args: ["network", "connect", network, other],
      });
      requireSuccess(connected);
    },
    async log(): Promise<string[]> {
      const result = await readEngine(engine, { args: ["logs", container] });
      switch (result.kind) {
        case "success": {
          if (!result.value.found) {
            return [];
          }
          const lines = decode(result.value.item.stdout).split(/\r?\n/);
          if (lines.length > 0 && lines[lines.length - 1] === "") {
            lines.pop();
          }
          return lines;
        }
        case "failure":
        case "unknown":
          throw new Error(result.message);
        default:
          return assertNever(result);
      }
    },
    async cleanup(): Promise<void> {
      const removedContainer = await changeEngine(engine, {
        args: ["rm", "--force", container],
      });
      requireSuccess(removedContainer);
      const removedNetwork = await changeEngine(engine, {
        args: ["network", "rm", network],
      });
      requireSuccess(removedNetwork);
    },
  };
}

export async function startTestDestination(target: E2eTarget): Promise<TestDestination> {
  const { subnet, address } = randomSubnet();
  return await startDestination(target, {
    container: `manamurl-destination-${target.runId}`,
    network: `manamurl-destination-net-${target.runId}`,
    subnet,
    address,
    aliases: ["listed.test", "unlisted.test"],
  });
}

export async function startPrivateDestination(target: E2eTarget): Promise<TestDestination> {
  const { subnet, address } = randomPrivateSubnet();
  return await startDestination(target, {
    container: `manamurl-private-${target.runId}`,
    network: `manamurl-private-net-${target.runId}`,
    subnet,
    address,
    aliases: ["private.test"],
  });
}
