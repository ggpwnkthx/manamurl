# M2-S4 Gate HTTP rules and gate replacement

Milestone: M2 workspace
Sprint: M2-S4
Depends on: M2-S3
Requirements: EGR 33-44, 49-57; TST 14
Specifications: docs/specs/isolation/network-access.md, docs/specs/quality/testing.md
Tasks: 13
New dependencies: none

## Goal

The proxy of the gate handles each HTTP request form. A workspace that starts again uses its network again only after a comparison.
A change of the allowlist gives the workspace a new gate, and no step of the replacement opens the network or loses the old rules.
A workspace without a route stays `running` and has a network fault.

## Prerequisites

```sh
bun run check
bun test tests/e2e/network-modes.test.ts
bun scripts/dev/demo-m2-s3.ts
```

Expected: exit code 0; `0 fail`; the last line `M2-S3 DEMO PASSED`.

## Deliveries

- D1: The gate applies the HTTP rules of EGR-33 to EGR-40 (M2-S4-T01, M2-S4-T02, M2-S4-T03).
- D2: A restart reuses the network only if each property agrees (M2-S4-T04).
- D3: A gate replacement keeps complete rules at each moment, also after a failure, a lost answer and an interruption (M2-S4-T05 to M2-S4-T09b).
- D4: A workspace without a route keeps its state and gets a network fault (M2-S4-T10).
- D5: An end-to-end test shows that a workspace connects only to addresses that its network mode permits (M2-S4-T11).

## Tasks

### M2-S4-T01 Refuse request forms that name no destination

- Size: small
- Depends on: none
- Implements: EGR-33, EGR-34, EGR-35
- Read: docs/specs/isolation/network-access.md section 4 "HTTP and tunnels"
- Files: create `src/supervisor/gate/request-head.ts`; create `src/supervisor/gate/request-head.test.ts`; change `src/supervisor/gate/proxy.ts`; change `src/supervisor/gate/proxy.test.ts`
- Gives:
  - `RequestHead` in `src/supervisor/gate/request-head.ts`: `type RequestHead = { method: string; destination: { host: string; port: number }; path: string; headers: [string, string][]; tunnel: boolean }`
  - `parseRequestHead` in `src/supervisor/gate/request-head.ts`: `parseRequestHead(head: string): Outcome<RequestHead, "bad_request">`
- Uses:
  - `startProxy` in `src/supervisor/gate/proxy.ts`: `startProxy(deps: { rules: GateRules; resolve: (name: string) => Promise<Outcome<string[]>>; connect: (address: string, port: number) => Promise<Outcome<Socket>>; log: (line: GateLogLine) => void; clock: Clock }): ProxyServer` (M2-S3-T08)
  - `decideDestination` in `src/shared/gate-rules.ts`: `decideDestination(rules: GateRules, name: string, port: number): { permitted: true } | { permitted: false; reason: "port" | "no_rule" }` (M2-S3-T05)

**Goal.** The proxy answers `400` for each request that does not name a full HTTP destination.

**Steps**

1. Create `request-head.ts` with the pure function `parseRequestHead`. `path` is the path with the query, and `/` if the target has none. For `CONNECT`, `tunnel` is `true` and `path` is empty.
2. For `CONNECT`, the target must be `<host>:<port>` or `[<IPv6>]:<port>`. An absent port gives `bad_request` (EGR-35). The port must be a decimal number from 1 to 65535.
3. For each other method, the target must start with `http://` in capital or small letters. A relative target (EGR-33), `*`, `https://` and each other protocol (EGR-34) give `bad_request`. The port is 80 without a value.
4. Refuse a target with a user name (`user@host`), a header line without a colon, a control character in a header, and a line that ends without `\r\n`.
5. In `proxy.ts`, call `parseRequestHead` for each request head, before `decideDestination` and before each lookup. For `bad_request`, answer `HTTP/1.1 400 Bad Request` with `Connection: close` and an empty body.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `EGR-33 EGR-34 EGR-35: the three targets of the specification get 400` | `src/supervisor/gate/proxy.test.ts` | Through a real socket to `startProxy` with the mode `public`: `GET /page HTTP/1.1`, `GET https://example.org/page HTTP/1.1` and `CONNECT example.org HTTP/1.1` get a first line `HTTP/1.1 400 Bad Request`. `resolve` and `connect` have no call. |
| `EGR-34: other forms are refused` | `src/supervisor/gate/request-head.test.ts` | `GET ftp://a/`, `OPTIONS *`, `GET http://u:p@a/`, `CONNECT a:0`, `CONNECT a:70000`, `CONNECT a:x`, a header line `abc`, and a head with `\n` line ends give `bad_request`. |
| `EGR-33: a full address gives its destination` | same | `GET http://example.org/page?x=1` gives `{ host: "example.org", port: 80 }` and the path `/page?x=1`. `http://[2001:200::1]:8080/` gives the host `2001:200::1` and the port 8080. `CONNECT example.org:443` gives `tunnel: true` and the port 443. |

**Acceptance**

```sh
bun test src/supervisor/gate/proxy.test.ts
bun test src/supervisor/gate/request-head.test.ts
bun run check
```

Expected: `6 pass`, `0 fail`; `2 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] `proxy.ts` has no second parser of a target.

**Common mistakes.** The class `URL` changes a host and accepts forms such as `http:/a`. Use it only after the check of the start text, and compare its host with the text of the request.

### M2-S4-T02 Forward plain HTTP requests

- Size: medium
- Depends on: M2-S4-T01
- Implements: EGR-38, EGR-39, EGR-40
- Read: docs/specs/isolation/network-access.md section 4 "HTTP and tunnels"
- Files: create `src/supervisor/gate/forward-request.ts`; create `src/supervisor/gate/forward-request.test.ts`; change `src/supervisor/gate/proxy.ts`; change `src/supervisor/gate/request-head.ts`; change `tests/e2e/network-modes.test.ts`
- Gives:
  - `forwardHead` in `src/supervisor/gate/forward-request.ts`: `forwardHead(request: RequestHead): string`
- Uses:
  - `RequestHead` in `src/supervisor/gate/request-head.ts`: `type RequestHead = { method: string; destination: { host: string; port: number }; path: string; headers: [string, string][]; tunnel: boolean }` (M2-S4-T01)
  - `parseRequestHead` in `src/supervisor/gate/request-head.ts`: `parseRequestHead(head: string): Outcome<RequestHead, "bad_request">` (M2-S4-T01)
  - `startProxy` in `src/supervisor/gate/proxy.ts`: `startProxy(deps: { rules: GateRules; resolve: (name: string) => Promise<Outcome<string[]>>; connect: (address: string, port: number) => Promise<Outcome<Socket>>; log: (line: GateLogLine) => void; clock: Clock }): ProxyServer` (M2-S3-T08)
  - `startTestDestination` in `src/testing/test-destination.ts`: `startTestDestination(target: E2eTarget): Promise<TestDestination>` (M2-S3-T01)
  - `makeTestWorkspace` in `src/testing/workspace-target.ts`: `makeTestWorkspace(target: E2eTarget, change?: TestChange): Promise<TestWorkspace>` (M2-S1-T02)
  - `TestDestination` in `src/testing/test-destination.ts`: `type TestDestination = { address: string; network: string; attach(container: string): Promise<void>; log(): Promise<string[]>; cleanup(): Promise<void> }` (M2-S3-T01)
  - `TestWorkspace` in `src/testing/workspace-target.ts`: `type TestWorkspace = { engine: HostEngine; id: string; name: string; images: { workspace: string; helper: string }; targets: AuditTarget[]; exec(argv: string[], user?: string): Promise<ProgramResult>; replace(): Promise<void>; cleanup(): Promise<void> }` (M2-S3-T10b)
  - `TestClock` in `src/testing/test-clock.ts`: `class TestClock implements Clock { constructor(start: number); advance(ms: number): void }` (M0-S1-T08, source)
  - `forEachTarget` in `src/testing/e2e-target.ts`: `forEachTarget(subject: string, body: (target: E2eTarget) => void): void` (M1-S1-T12)

**Goal.** A permitted HTTP request goes to the checked address with safe headers.

**Steps**

1. Create `forward-request.ts` with `forwardHead`. It writes `<method> <path> HTTP/1.1`, `Host` from the target (with the port if it is not 80), the other headers, and `Connection: close`.
2. Leave out the headers `Host`, `Proxy-Authorization`, `Proxy-Connection`, `Connection`, `Keep-Alive`, `TE` and `Upgrade` of the client, in capital or small letters. Also leave out each header that the `Connection` header of the client names.
3. In `proxy.ts`, use the same decision, lookup and address check for methods other than `CONNECT`: refusal gives `403` and the same log, failed or unknown lookup/connect gives `502`, bad request gives `400`. Send the new head, copy body and response, and remove `501`.
4. Forward one request for each client connection. Copy the body by `Content-Length` or by chunks and ignore each later byte, so that a second request does not go to the first destination. Close the client connection when the destination closes.
5. In `parseRequestHead`, a request with `Content-Length` and `Transfer-Encoding` together, with two different lengths, or with a length that is not a decimal number gives `bad_request`.
6. In `tests/e2e/network-modes.test.ts`, keep the one shared destination and the two shared workspaces made in `beforeAll`; the destination is attached to the public gate and to the open main container there.
7. In `afterAll`, remove each workspace first and then the destination, keeping the target engine in a variable set in `beforeAll` for direct cleanup. `forEachTarget` closes the target after `afterAll` (Q-73); each test removes only objects it makes itself.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `EGR-38 EGR-39 EGR-40: the destination gets the safe headers` | `src/supervisor/gate/forward-request.test.ts` | A real server on `127.0.0.1` behind `connect` records `GET http://example.org/page` with `Host: evil.test`, `Proxy-Authorization: Basic eA==`, `Connection: keep-alive, X-A` and `X-A: 1`: it gets `Host: example.org` and `Connection: close` one time each, and no `Proxy-Authorization` and `X-A`. |
| `EGR-38: a second request on one connection does not reach the first destination` | same | `POST http://a.test/` with `Content-Length: 2` and the body `ok`, and then `GET http://b.test/` in the same write: the server gets one request with the body `ok`, and `connect` has one call. |
| `EGR-38: a request with two body lengths is refused` | same | `Content-Length: 2` with `Transfer-Encoding: chunked`, and `Content-Length: 2` with `Content-Length: 3`: `400`, and `connect` has no call. |
| `EGR-38 EGR-40: an HTTP request goes through the gate` | `tests/e2e/network-modes.test.ts` | In the mode `public` with an attached gate, `curl --silent http://listed.test/` in the main container prints `destination 80`, then `Host: listed.test` and `Connection: close` in the request head that the destination sends back. |

**Acceptance**

```sh
bun test src/supervisor/gate/forward-request.test.ts
bun test tests/e2e/network-modes.test.ts
bun run check
```

Expected: `3 pass`, `0 fail`; `4 pass`, `0 fail` on the target `podman@local`; exit code 0.

**Done when**
- [ ] The path of a plain request uses the same address check as a tunnel: one function, two callers.

### M2-S4-T03 Open a tunnel only after the connection

- Size: small
- Depends on: M2-S4-T02
- Implements: EGR-36, EGR-37
- Read: docs/specs/isolation/network-access.md section 4 "HTTP and tunnels"
- Files: create `src/supervisor/gate/tunnel.ts`; create `src/supervisor/gate/tunnel.test.ts`; change `src/supervisor/gate/proxy.ts`
- Gives: none
- Uses:
  - `startProxy` in `src/supervisor/gate/proxy.ts`: `startProxy(deps: { rules: GateRules; resolve: (name: string) => Promise<Outcome<string[]>>; connect: (address: string, port: number) => Promise<Outcome<Socket>>; log: (line: GateLogLine) => void; clock: Clock }): ProxyServer` (M2-S3-T08)
  - `makeTestAuthority` in `src/testing/certificates.ts`: `makeTestAuthority(): Promise<TestAuthority>` (M1-S3-T06)
  - `makeTestCertificate` in `src/testing/certificates.ts`: `makeTestCertificate(authority: TestAuthority, host?: "127.0.0.1" | "localhost"): Promise<TestCertificate>` (M1-S3-T06)
  - `TestClock` in `src/testing/test-clock.ts`: `class TestClock implements Clock { constructor(start: number); advance(ms: number): void }` (M0-S1-T08, source)

**Goal.** A tunnel tells the truth about its connection and carries each byte unchanged.

**Steps**

1. Create `tunnel.ts` with `openTunnel(client: Socket, destination: Socket, first: Uint8Array): void`. `Socket` is the type of `node:net`. `first` has the bytes that the client sent after its request head. Move the code that copies from `proxy.ts` to this file.
2. In `proxy.ts`, send `HTTP/1.1 200 Connection Established` and an empty line only after `connect` gave `success`. Before that, send nothing.
3. In `openTunnel`, copy the bytes in each direction without a change. Stop the read of one socket when the other socket has more than `TUNNEL_BUFFER_BYTES = 1048576` that wait (addition to the specification), and continue after it drains.
4. When one side ends its direction, end the write side of the other socket and keep the other direction open. When one side breaks, destroy the other.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `EGR-36: 200 comes only after the destination accepted` | `src/supervisor/gate/tunnel.test.ts` | `connect` gives a promise that the test keeps open: the client has 0 bytes. After `success`, its first line is `HTTP/1.1 200 Connection Established`. In a second case, after `failure("refused", "x")`, it is `HTTP/1.1 502 Bad Gateway`. |
| `EGR-37: encrypted data passes unchanged` | same | A `node:tls` client and a TLS server with the certificate of `makeTestCertificate(authority, "localhost")` talk through the proxy. 5 MiB of random bytes in each direction arrive with the same SHA-256. The client has the option `ca` with `authorityPem`. |
| `EGR-37: one closed direction keeps the other open` | same | The client ends its side. After the server sees the end, it sends 1000 bytes and closes. The client gets 1000 bytes and then the end. |

**Acceptance**

```sh
bun test src/supervisor/gate/tunnel.test.ts
bun run check
```

Expected: `3 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] No code of the gate reads the contents of a tunnel.

### M2-S4-T04 Compare a network before its reuse

- Size: medium
- Depends on: none
- Implements: EGR-41, EGR-42
- Read: docs/specs/isolation/network-access.md section 5 "Network reuse and gate replacement", the property table
- Files: create `src/controller/network-access/network-reuse.ts`; create `src/controller/network-access/network-reuse.test.ts`; change `src/controller/network-access/workspace-access.ts`; change `src/controller/network-access/gate-container.ts`; change `src/testing/workspace-target.ts`; create `tests/e2e/network-reuse.test.ts`
- Gives:
  - `checkNetwork` in `src/controller/network-access/network-reuse.ts`: `checkNetwork(facts: HostEngineFacts, report: unknown, expected: { name: string; labels: Record<string, string>; internal: boolean }): Outcome<{ subnet: string }, "property_differs">`
  - `GateReason` in `src/controller/network-access/gate-container.ts`: `type GateReason = CreateReason | NetworkReason | "property_differs"`
- Uses:
  - `HostEngineFacts` in `src/controller/containers/host-engine.ts`: `type HostEngineFacts = { engine: "podman" | "docker"; version: string; architecture: "x86_64" | "arm64"; seccomp: "yes" | "no" | "not_known"; appArmor: "yes" | "no" | "not_known" }` (M2-S1-T01)
  - `ensureWorkspaceAccess` in `src/controller/network-access/workspace-access.ts`: `ensureWorkspaceAccess(engine: HostEngine, ids: IdSource, input: { workspaceId: string; projectId: string; helperImage: string; network: WorkspaceNetworkInput }): Promise<Outcome<WorkspaceAccess, GateReason>>` (M2-S3-T10)
  - `ensureOutNetwork` in `src/controller/network-access/gate-container.ts`: `ensureOutNetwork(engine: HostEngine, ids: IdSource): Promise<Outcome<true, NetworkReason>>` (M2-S3-T03)
  - `createNetwork` in `src/controller/network-access/workspace-network.ts`: `createNetwork(engine: HostEngine, ids: IdSource, input: { name: string; internal: boolean; labels: (subnet: string) => Record<string, string> }): Promise<Outcome<{ name: string; subnet: string }, NetworkReason>>` (M2-S3-T01b)
  - `makeObjectModel` in `src/testing/object-model.ts`: `makeObjectModel(): ObjectModel` (M2-S1-T10)
  - `makeTestWorkspace` in `src/testing/workspace-target.ts`: `makeTestWorkspace(target: E2eTarget, change?: TestChange): Promise<TestWorkspace>` (M2-S1-T02)
  - `TestWorkspace` in `src/testing/workspace-target.ts`: `type TestWorkspace = { engine: HostEngine; id: string; name: string; images: { workspace: string; helper: string }; targets: AuditTarget[]; exec(argv: string[], user?: string): Promise<ProgramResult>; replace(): Promise<void>; cleanup(): Promise<void> }` (M2-S3-T10b)
  - `workspaceNames` in `src/controller/data-model/object-names.ts`: `workspaceNames(id: string): { main: string; network: string; gate: string; newGate: string; engine: string; codeVolume: string; homeVolume: string; engineVolume: string; ownerVolume: string }` (M2-S1-T08)
  - `workspaceLabels` in `src/controller/data-model/object-labels.ts`: `workspaceLabels(input: { workspaceId: string; projectId: string; role?: "workspace" | "engine" | "egress" | "helper" }): Record<string, string>` (M2-S1-T08)
  - `networkLabels` in `src/controller/data-model/object-labels.ts`: `networkLabels(input: { workspaceId: string; projectId: string; subnet: string }): Record<string, string>` (M2-S3-T01b)
  - `makeRecordingEngine` in `src/testing/recording-engine.ts`: `makeRecordingEngine(answer: (call: RecordedCall) => Outcome<unknown, string>, facts?: Partial<HostEngineFacts>): RecordingEngine & { calls: RecordedCall[] }` (M2-S1-T01)
  - `systemIdSource` in `src/shared/id-source.ts`: `const systemIdSource: IdSource` (M0-S1-T08)

**Goal.** A network with the correct name and a wrong property is not used again.

**Steps**

1. In `network-reuse.ts`, export `checkNetwork`. Read `driver`, `subnets[].subnet`, `internal`, `dns_enabled`, `labels` (Podman) or `Driver`, `IPAM.Config[].Subnet`, `Internal`, `Options`, `Labels` (Docker), with one `zod` schema per engine. The checked fields are optional, so a missing field becomes `absent` in step 3.
2. Check in sequence, names in brackets: driver `bridge` (`driver`); one subnet `/28` in `10.213.0.0/16` equals label `manamurl.subnet` (`subnet`); each value of `expected.labels` (`label <key>`); `internal` mode; for internal Podman `dns_enabled` `false` (`dns`) and Docker from 27.1 option `com.docker.network.bridge.gateway_mode_ipv4` `isolated` (`gateway mode`).
3. A different or absent property gives `failure("property_differs", "<network>: the property <property> is <found or 'absent'> and not <expected>")` for the first one.
4. In `ensureWorkspaceAccess`, keep the owner check: an absent or different `manamurl.workspace` label gives `failure("name_in_use", "<name>: a network with this name belongs to a different workspace")` or the container text of the source, and removes nothing (fact 21).
5. If the network is there, call `checkNetwork` with `workspaceLabels({ workspaceId: input.workspaceId, projectId: input.projectId })` and the mode's `internal` instead of `network rm`. `success` uses its subnet with no `network create`; `property_differs` stops with that failure and no delete/repair; `unknown` gives `unknown`.
6. In `ensureOutNetwork`, when inspection finds `manamurl-out`, call `checkNetwork(engine.facts, report, { name: "manamurl-out", labels: { "manamurl.managed": "1", "manamurl.role": "egress" }, internal: false })`: `success` gives `success(true)`, `failure` or `unknown` goes back. After `name_in_use`, check the network of the second inspection in the same way.
7. In `workspace-target.ts`, let `replace()` keep the network. Only `cleanup()` removes it.
8. In `tests/e2e/network-reuse.test.ts`, make the prepared network with `createNetwork` with `name: names.network`, `internal: false`, labels from `networkLabels` for id/projectId/subnet, so its subnet avoids all networks in `10.213.0.0/16` (fact 22). In `finally` remove workspace first, then prepared network if present; leave `manamurl-out` and `manamurl-host` (fact 20).

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `EGR-41: a network with all properties is used again` | `src/controller/network-access/network-reuse.test.ts` | Written reports for Podman 5.7.0 and Docker 28.0.0, for an internal network, a network of the mode `open` and `manamurl-out`: `success` with the subnet `10.213.7.16/28`. With `makeObjectModel`, a second `ensureWorkspaceAccess` sends no `network create`, and its `subnet` is the same. |
| `EGR-42: each different or absent property refuses the reuse` | same | For the six properties in turn, one report with a different value and one without the field: `property_differs` with the text of step 4, for example `manamurl-aaaaaaaaaa: the property dns is absent and not false`. The subnet `10.213.7.32/28` with the label `10.213.7.16/28` gives `subnet`. `fault("inspect network", unknown("timeout", "x"))` gives `unknown`. |
| `EGR-41 EGR-42: a prepared network with a direct route is refused` | `tests/e2e/network-reuse.test.ts` | The test makes `manamurl-<id>` with the correct labels and without `--internal`. `makeTestWorkspace` with this `id` throws a message with `the property internal is false and not true`, and there is no container `manamurl-<id>`. For a correct workspace, `id` of the network is the same before and after `replace()`. |

**Acceptance**

```sh
bun test src/controller/network-access/network-reuse.test.ts
bun test tests/e2e/network-reuse.test.ts
bun run check
```

Expected: `2 pass`, `0 fail`; `1 pass`, `0 fail` on the target `podman@local`; exit code 0.

**Done when**
- [ ] The function changes nothing on the engine.

### M2-S4-T05 Examine the proxy from inside the gate

- Size: medium
- Depends on: M2-S4-T03
- Implements: none
- Secondary: EGR-52
- Read: docs/specs/isolation/network-access.md section 4 "The replacement of a gate"
- Files: create `src/supervisor/gate/gate-check.ts`; create `src/supervisor/gate/gate-check.test.ts`; change `src/supervisor/main.ts`; change `src/container/main.ts`; create `src/controller/network-access/probe-gate.ts`; create `src/controller/network-access/probe-gate.test.ts`
- Gives:
  - `GateState` in `src/controller/network-access/probe-gate.ts`: `type GateState = { running: boolean; address: string | undefined; rules: string | undefined; labels: Record<string, string> }`
  - `readGateState` in `src/controller/network-access/probe-gate.ts`: `readGateState(engine: HostEngine, gate: string, network: string): Promise<Outcome<Found<GateState>, string>>`
  - `probeGate` in `src/controller/network-access/probe-gate.ts`: `probeGate(engine: HostEngine, gate: string, network: string, address: string): Promise<Outcome<true, "no_answer">>`
- Uses:
  - `HostEngine` in `src/controller/containers/host-engine.ts`: `interface HostEngine { readonly facts: HostEngineFacts; read(args: string[]): EngineReply; change(args: string[], stdin?: string): EngineReply; run(args: string[], stdin?: string): ProgramReply; inspect(kind: ObjectKind, name: string): InspectReply; readHostFile(path: string): FileReply }` (M2-S1-T01)
  - `SUPERVISOR_WORDS` in `src/container/main.ts`: `const SUPERVISOR_WORDS: readonly string[]` (M2-S3-T02)
  - `runSupervisorProgram` in `src/supervisor/main.ts`: `runSupervisorProgram(argv: string[], env: Record<string, string | undefined>): Promise<number>` (M2-S3-T02)
  - `startProxy` in `src/supervisor/gate/proxy.ts`: `startProxy(deps: { rules: GateRules; resolve: (name: string) => Promise<Outcome<string[]>>; connect: (address: string, port: number) => Promise<Outcome<Socket>>; log: (line: GateLogLine) => void; clock: Clock }): ProxyServer` (M2-S3-T08)
  - `makeRecordingEngine` in `src/testing/recording-engine.ts`: `makeRecordingEngine(answer: (call: RecordedCall) => Outcome<unknown, string>, facts?: Partial<HostEngineFacts>): RecordingEngine & { calls: RecordedCall[] }` (M2-S1-T01)
  - `TestClock` in `src/testing/test-clock.ts`: `class TestClock implements Clock { constructor(start: number); advance(ms: number): void }` (M0-S1-T08, source)

**Goal.** The controller can learn if the proxy of a gate answers at one exact address.

**Steps**

1. Create `gate-check.ts` with `runGateCheck(address: string, deps: { clock: Clock; print: (line: string) => void }): Promise<number>`. It connects to `<address>:3128`, sends `GET / HTTP/1.1` with an empty line, and expects a first line `HTTP/1.1 400`. It prints `answers` and returns 0, or prints the cause and returns 1.
2. Set `GATE_CHECK_LIMIT_MS = 2000` for the whole check (addition to the specification). At the limit, print `no answer in 2 seconds` and return 1.
3. Add the word `gate-check` to `SUPERVISOR_WORDS` in `src/container/main.ts`, and to `runSupervisorProgram` in `src/supervisor/main.ts`: `gate-check <address>`.
4. In `probe-gate.ts`, export `readGateState`. `address` is `NetworkSettings.Networks[<network>].IPAddress`; an empty text and an absent network give `undefined`. `rules` is `MANAMURL_GATE_RULES` in `Config.Env`; `labels` is `Config.Labels` else `{}`.
5. `running` is true only when `State.Running` is true; `State.Running` false, including `State.Status` `stopped` or `exited`, is not running (Q-46). A found report is `success(found(...))`, an absent container is `success(ABSENT)`, and a `failure` or `unknown` of `inspect` goes back unchanged.
6. Export `probeGate`. It first calls `readGateState`. If the gate is absent, does not run or has a different address on the network, give `failure("no_answer", <which one>)`. `unknown` stays `unknown`. A `failure` of `readGateState` goes back with the same reason and message.
7. Then `probeGate` calls `engine.run(["exec", gate, "/opt/manamurl/bin/manamurl", "gate-check", address])`. Exit code 0 is `success`, 1 gives `failure("no_answer", <output>)`, and each other code gives `unknown("no_answer", <stderr>)`. A `failure` or `unknown` of `engine.run` goes back unchanged. The check runs in the gate, because an agent can change what a program in the main container sees.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `EGR-52: the check sees a proxy, no proxy and a silent server` | `src/supervisor/gate/gate-check.test.ts` | `startProxy` that listens at `127.0.0.2:3128` gives 0 and `answers`. A closed port at `127.0.0.3` gives 1. A server at `127.0.0.4:3128` that accepts and is silent gives 1 and `no answer in 2 seconds` after `advance(2000)`. |
| `EGR-52: the address must belong to the gate` | `src/controller/network-access/probe-gate.test.ts` | A report with the address `10.213.7.20` for the question `10.213.7.18`, a report with `State.Running` `false`, and an absent gate give `no_answer`, and `calls` has no `run`. `inspect` with `unknown` gives `unknown`. |
| `EGR-52: a lost answer of the check is not known` | same | `run` with `unknown`, and with the exit code 125, gives `unknown`. The exit code 1 gives `no_answer`, and 0 gives `success`. |

**Acceptance**

```sh
bun test src/supervisor/gate/gate-check.test.ts
bun test src/controller/network-access/probe-gate.test.ts
bun run check
```

Expected: `1 pass`, `0 fail`; `2 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] `manamurl gate-check` contacts only the address of its argument.

### M2-S4-T06 Make a new gate ready adjacent to the old one

- Size: medium
- Depends on: M2-S4-T05
- Implements: EGR-49, EGR-50
- Secondary: ISO-36
- Read: docs/specs/isolation/network-access.md section 4 "The replacement of a gate"
- Files: create `src/controller/network-access/gate-replacement.ts`; create `src/controller/network-access/gate-replacement.test.ts`; create `tests/e2e/gate-replacement.test.ts`; change `src/controller/containers/audit.ts`; change `src/controller/containers/audit.test.ts`; change `src/testing/object-model.ts`
- Gives:
  - `ReplacementReason` in `src/controller/network-access/gate-replacement.ts`: `type ReplacementReason = GateReason | "audit_failed" | "no_answer" | "time_limit" | "no_gate"`
  - `ReplacementDeps` in `src/controller/network-access/gate-replacement.ts`: `type ReplacementDeps = { engine: HostEngine; audit: Audit; clock: Clock }`
  - `ReplacementInput` in `src/controller/network-access/gate-replacement.ts`: `type ReplacementInput = { workspaceId: string; projectId: string; network: string; subnet: string; image: string; newRules: GateRules; oldRules: GateRules }`
  - `prepareNewGate` in `src/controller/network-access/gate-replacement.ts`: `prepareNewGate(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, ReplacementReason>>`
  - `AuditDeps` in `src/controller/containers/audit.ts`: `type AuditDeps = { engine: HostEngine; kernelReport: KernelReportSource; clock: Clock; record: (result: AuditResult) => Promise<Outcome<true, string>>; requireWorkspace?: false }`
- Uses:
  - `createGate` in `src/controller/network-access/gate-container.ts`: `createGate(engine: HostEngine, input: GateInput): Promise<Outcome<true, GateReason>>` (M2-S3-T03)
  - `NEW_GATE_OFFSET` in `src/controller/network-access/gate-container.ts`: `const NEW_GATE_OFFSET = 4` (M2-S3-T03)
  - `addressAt` in `src/controller/network-access/workspace-network.ts`: `addressAt(subnet: string, offset: number): string` (M2-S3-T01b)
  - `probeGate` in `src/controller/network-access/probe-gate.ts`: `probeGate(engine: HostEngine, gate: string, network: string, address: string): Promise<Outcome<true, "no_answer">>` (M2-S4-T05)
  - `workspaceNames` in `src/controller/data-model/object-names.ts`: `workspaceNames(id: string): { main: string; network: string; gate: string; newGate: string; engine: string; codeVolume: string; homeVolume: string; engineVolume: string; ownerVolume: string }` (M2-S1-T08)
  - `workspaceLabels` in `src/controller/data-model/object-labels.ts`: `workspaceLabels(input: { workspaceId: string; projectId: string; role?: "workspace" | "engine" | "egress" | "helper" }): Record<string, string>` (M2-S1-T08)
  - `createAudit` in `src/controller/containers/audit.ts`: `createAudit(deps: AuditDeps): Audit` (M2-S2-T07)
  - `Audit` in `src/controller/containers/startup-sequence.ts`: `type Audit = (targets: AuditTarget[]) => Promise<Outcome<true, "audit_failed">>` (M2-S1-T14)
  - `makeObjectModel` in `src/testing/object-model.ts`: `makeObjectModel(): ObjectModel` (M2-S1-T10)
  - `startTestDestination` in `src/testing/test-destination.ts`: `startTestDestination(target: E2eTarget): Promise<TestDestination>` (M2-S3-T01)
  - `readGateState` in `src/controller/network-access/probe-gate.ts`: `readGateState(engine: HostEngine, gate: string, network: string): Promise<Outcome<Found<GateState>, string>>` (M2-S4-T05)
  - `TestClock` in `src/testing/test-clock.ts`: `class TestClock implements Clock { constructor(start: number); advance(ms: number): void }` (M0-S1-T08, source)

**Goal.** A new gate with the new rules runs at offset 4, and the old gate does its work without a change.

**Steps**

1. In `audit.ts`, add `requireWorkspace` to the dependencies of `createAudit`. With `false`, a list without role `workspace` can pass; an empty list still fails. A list with role `workspace` is unchanged. Only the new-gate audit uses `false`, and its `record` writes nothing to the store.
2. In `object-model.ts`, handle `network connect --ip` (given `--ip`, else a network address), `network disconnect`, `rename`, and `run exec <gate> ... gate-check <address>` (exit 0 if that container runs and has that address, else 1). Container `inspect` adds `NetworkSettings.Networks[name].IPAddress` and `Config.Env` from `--env`.
3. In `gate-replacement.ts`, export `prepareNewGate`. Inspect `newGate`: `failure` or `unknown` goes back unchanged. If found with `manamurl.workspace` equal to `input.workspaceId`, remove it with `stop --time 2 <newGate>` and `rm <newGate>`; else give `failure("name_in_use", "<newGate>: a container with this name belongs to a different workspace")` and remove nothing (fact 21).
4. Call `createGate` with the name `newGate`, `NEW_GATE_OFFSET`, `newRules`, the image and `workspaceLabels` with role `egress`. Then call `deps.audit([{ name: newGate, role: "egress" }])`. Each result other than `success` goes to the caller.
5. Call `probeGate` for the new gate at offset 4 each 500 ms of `deps.clock` until `success`. `no_answer` tries again; `unknown` ends and goes back unchanged. The caller sets the time limit (M2-S4-T08). In the unit test await each probe before advancing the `TestClock` 500 ms; do not advance on `calls` alone while a `fault` with `times` is pending.
6. `prepareNewGate` sends no command that names the old gate. Each result other than `success` goes to the caller.
7. In the end-to-end test, the `audit` of the dependencies first calls `attach` of the test destination for the target and then the real audit, so the new gate reaches `listed.test`. Its `kernelReport` gives `failure("refused", "not used")`. The target closes after the file's `afterAll` (Q-73).
8. In `tests/e2e/gate-replacement.test.ts`, `beforeAll` makes one destination and one allowlist workspace (`listed.test`), attaches the destination to the old gate, and keeps `target.engine` in a variable. `afterAll` removes `newGate` if its label matches, then workspace and destination; leave `manamurl-out` and `manamurl-host`. T06 removes its `newGate` in `finally`; later tests share these objects.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `EGR-49 EGR-50: the old gate stays until the new gate is ready` | `src/controller/network-access/gate-replacement.test.ts` | The test gives the exit code 1 for the first two `gate-check` calls, and then the answer of the model. After `advance(1000)`: `success`. The new gate has offset 4 and `MANAMURL_GATE_RULES` of the new rules. No entry of `calls` has the name of the old gate as an argument. |
| `EGR-50: a new gate that fails its audit does not become ready` | same | `audit` gives `audit_failed`: the result is `failure` `audit_failed`, no `gate-check` was sent, and no entry of `calls` has the name of the old gate. |
| `ISO-36: an audit without a main container needs its option` | `src/controller/containers/audit.test.ts` | One good target with the role `egress`: `audit_failed` without `requireWorkspace`, `success` with `requireWorkspace: false`. An empty list gives `audit_failed` in the two cases. |
| `EGR-49: the two gates run at offset 4 and offset 2` | `tests/e2e/gate-replacement.test.ts` | The mode `allowlist` with `listed.test`, new rules `unlisted.test`. During `prepareNewGate`, a request each second to `http://listed.test/` prints `destination 80` each time. After it, `readGateState` gives the offsets 2 and 4, and `http://unlisted.test/` still gets `403`. |

**Acceptance**

```sh
bun test src/controller/network-access/gate-replacement.test.ts
bun test src/controller/containers/audit.test.ts
bun test tests/e2e/gate-replacement.test.ts
bun run check
```

Expected: `2 pass`, `0 fail`; `5 pass`, `0 fail`; `1 pass`, `0 fail` on the target `podman@local`; exit code 0.

**Done when**
- [ ] The offset 4 comes from the constant `NEW_GATE_OFFSET`.

### M2-S4-T07 Move the address to the new gate

- Size: medium
- Depends on: M2-S4-T06
- Implements: EGR-51, EGR-52
- Read: docs/specs/isolation/network-access.md section 4 "The replacement of a gate"
- Files: change `src/controller/network-access/gate-replacement.ts`; change `src/controller/network-access/gate-replacement.test.ts`; change `tests/e2e/gate-replacement.test.ts`
- Gives:
  - `switchGates` in `src/controller/network-access/gate-replacement.ts`: `switchGates(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, ReplacementReason>>`
- Uses:
  - `ReplacementDeps` in `src/controller/network-access/gate-replacement.ts`: `type ReplacementDeps = { engine: HostEngine; audit: Audit; clock: Clock }` (M2-S4-T06)
  - `ReplacementInput` in `src/controller/network-access/gate-replacement.ts`: `type ReplacementInput = { workspaceId: string; projectId: string; network: string; subnet: string; image: string; newRules: GateRules; oldRules: GateRules }` (M2-S4-T06)
  - `ReplacementReason` in `src/controller/network-access/gate-replacement.ts`: `type ReplacementReason = GateReason | "audit_failed" | "no_answer" | "time_limit" | "no_gate"` (M2-S4-T06)
  - `prepareNewGate` in `src/controller/network-access/gate-replacement.ts`: `prepareNewGate(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, ReplacementReason>>` (M2-S4-T06)
  - `probeGate` in `src/controller/network-access/probe-gate.ts`: `probeGate(engine: HostEngine, gate: string, network: string, address: string): Promise<Outcome<true, "no_answer">>` (M2-S4-T05)
  - `readGateState` in `src/controller/network-access/probe-gate.ts`: `readGateState(engine: HostEngine, gate: string, network: string): Promise<Outcome<Found<GateState>, string>>` (M2-S4-T05)
  - `GATE_OFFSET` in `src/controller/network-access/gate-container.ts`: `const GATE_OFFSET = 2` (M2-S3-T03)
  - `addressAt` in `src/controller/network-access/workspace-network.ts`: `addressAt(subnet: string, offset: number): string` (M2-S3-T01b)
  - `workspaceNames` in `src/controller/data-model/object-names.ts`: `workspaceNames(id: string): { main: string; network: string; gate: string; newGate: string; engine: string; codeVolume: string; homeVolume: string; engineVolume: string; ownerVolume: string }` (M2-S1-T08)
  - `makeObjectModel` in `src/testing/object-model.ts`: `makeObjectModel(): ObjectModel` (M2-S1-T10)
  - `runGate` in `src/supervisor/gate/gate-main.ts`: `runGate(env: Record<string, string | undefined>, deps: GateDeps): Promise<number>` (M2-S3-T02)

**Goal.** The new gate takes offset 2, answers there, and only then the old gate goes away.

**Steps**

1. In `gate-replacement.ts`, export `switchGates`. It sends the commands of the next steps in this exact sequence, because an engine cannot give one address to two containers. Each result other than `success` goes to the caller.
2. Send `network disconnect <network> <gate>`, then `network disconnect <network> <newGate>`, then `network connect --ip <address at GATE_OFFSET> <network> <newGate>`. The proxy of the new gate follows its address by itself: `runGate` reads the addresses each 200 ms.
3. Call `probeGate` for the new gate at offset 2 each 500 ms of `deps.clock` until `success`. `failure` `no_answer` tries again; another `failure` or an `unknown` goes back unchanged. The caller sets the time limit (M2-S4-T08).
4. Read old and new gates with `readGateState`. Remove the old gate only if its label `manamurl.workspace` is `input.workspaceId`; else give `failure("name_in_use", "<gate>: a container with this name belongs to a different workspace")` and remove nothing (fact 21). Then `stop --time 2 <gate>` and `rm <gate>`.
5. Check the new gate label the same way; with absent or different label give `failure("name_in_use", "<newGate>: a container with this name belongs to a different workspace")` and send no rename. Then send `rename <newGate> <gate>` (table 12 of Data model).
6. Between the first `disconnect` and the `connect`, the workspace has no route. Do not connect the main container to a different network.
7. The e2e tests share the one destination and workspace of the file (`beforeAll`/`afterAll`; engine saved from `target.engine`; workspaces removed first, target closes after `afterAll`, Q-73). Test 1 goes `listed.test` to `unlisted.test`; test 2 uses new rules `listed.test` and leaves that complete rule set for M2-S4-T08.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `EGR-51 EGR-52: the old gate goes only after the answer at offset 2` | `src/controller/network-access/gate-replacement.test.ts` | After `prepareNewGate`, the `change` calls of `switchGates` are the six commands of steps 2 and 4 in this sequence. While `gate-check` has the exit code 1, `calls` has no `rm`. In the end, the model has one gate with the name `gate`, offset 2 and the new rules. |
| `EGR-51 EGR-52: the new rules apply at the same address` | `tests/e2e/gate-replacement.test.ts` | From `listed.test` to `unlisted.test`, in the main container: `http://unlisted.test/` prints `destination 80`, and `http://listed.test/` gets `403`. `readGateState` of the name `gate` has offset 2, `newGate` is absent, and `printenv` of the main container is the same as before. |
| `EGR-51: there is no time with open access` | same | During `prepareNewGate` and `switchGates` (new rules `listed.test`), a loop in the main container each 200 ms runs `curl --noproxy '*' --connect-timeout 1` to the address of the destination, and a request to `169.254.169.254` through the gate. No direct request has the exit code 0, and no request through the gate prints a status other than `403` or `000`. |

**Acceptance**

```sh
bun test src/controller/network-access/gate-replacement.test.ts
bun test tests/e2e/gate-replacement.test.ts
bun run check
```

Expected: `3 pass`, `0 fail`; `3 pass`, `0 fail` on the target `podman@local`; exit code 0.

**Done when**
- [ ] The main container has the same container identifier before and after.

**Common mistakes.** After `rename`, the caller must use the new name. Read the gate again with `readGateState` and do not keep the old name in a variable.

### M2-S4-T08 Put the old gate back after a failure

- Size: medium
- Depends on: M2-S4-T07
- Implements: EGR-43, EGR-53, EGR-54, EGR-57
- Read: docs/specs/isolation/network-access.md section 4 "The replacement of a gate"
- Files: change `src/controller/network-access/gate-replacement.ts`; change `src/controller/network-access/gate-replacement.test.ts`; change `tests/e2e/gate-replacement.test.ts`
- Gives:
  - `GateNotice` in `src/controller/network-access/gate-replacement.ts`: `type GateNotice = { workspaceId: string; cause: string; rulesInEffect: GateRules | undefined }`
  - `ReplacementDeps` in `src/controller/network-access/gate-replacement.ts`: `type ReplacementDeps = { engine: HostEngine; audit: Audit; clock: Clock; notify: (notice: GateNotice) => Promise<Outcome<true, string>> }`
  - `replaceGate` in `src/controller/network-access/gate-replacement.ts`: `replaceGate(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, ReplacementReason>>`
  - `rollBack` in `src/controller/network-access/gate-replacement.ts`: `rollBack(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, "no_gate">>`
- Uses:
  - `prepareNewGate` in `src/controller/network-access/gate-replacement.ts`: `prepareNewGate(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, ReplacementReason>>` (M2-S4-T06)
  - `switchGates` in `src/controller/network-access/gate-replacement.ts`: `switchGates(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, ReplacementReason>>` (M2-S4-T07)
  - `readGateState` in `src/controller/network-access/probe-gate.ts`: `readGateState(engine: HostEngine, gate: string, network: string): Promise<Outcome<Found<GateState>, string>>` (M2-S4-T05)
  - `probeGate` in `src/controller/network-access/probe-gate.ts`: `probeGate(engine: HostEngine, gate: string, network: string, address: string): Promise<Outcome<true, "no_answer">>` (M2-S4-T05)
  - `ReplacementInput` in `src/controller/network-access/gate-replacement.ts`: `type ReplacementInput = { workspaceId: string; projectId: string; network: string; subnet: string; image: string; newRules: GateRules; oldRules: GateRules }` (M2-S4-T06)
  - `ReplacementReason` in `src/controller/network-access/gate-replacement.ts`: `type ReplacementReason = GateReason | "audit_failed" | "no_answer" | "time_limit" | "no_gate"` (M2-S4-T06)
  - `GATE_OFFSET` in `src/controller/network-access/gate-container.ts`: `const GATE_OFFSET = 2` (M2-S3-T03)
  - `workspaceNames` in `src/controller/data-model/object-names.ts`: `workspaceNames(id: string): { main: string; network: string; gate: string; newGate: string; engine: string; codeVolume: string; homeVolume: string; engineVolume: string; ownerVolume: string }` (M2-S1-T08)
  - `makeObjectModel` in `src/testing/object-model.ts`: `makeObjectModel(): ObjectModel` (M2-S1-T10)
  - `makeRecordingEngine` in `src/testing/recording-engine.ts`: `makeRecordingEngine(answer: (call: RecordedCall) => Outcome<unknown, string>, facts?: Partial<HostEngineFacts>): RecordingEngine & { calls: RecordedCall[] }` (M2-S1-T01)
  - `TestClock` in `src/testing/test-clock.ts`: `class TestClock implements Clock { constructor(start: number); advance(ms: number): void }` (M0-S1-T08, source)
  - `TestDestination` in `src/testing/test-destination.ts`: `type TestDestination = { address: string; network: string; attach(container: string): Promise<void>; log(): Promise<string[]>; cleanup(): Promise<void> }` (M2-S3-T01)
  - `TestWorkspace` in `src/testing/workspace-target.ts`: `type TestWorkspace = { engine: HostEngine; id: string; name: string; images: { workspace: string; helper: string }; targets: AuditTarget[]; exec(argv: string[], user?: string): Promise<ProgramResult>; replace(): Promise<void>; cleanup(): Promise<void> }` (M2-S3-T10b)

**Goal.** Each failed replacement ends with the old gate and its old rules at offset 2, and the person learns this one time.

**Steps**

1. In `gate-replacement.ts`, export `replaceGate`. It calls `prepareNewGate`, then `switchGates`; any result other than `success` calls `rollBack` and returns the first result. If failed command is `rename`, old `gate` is absent, `newGate` runs at offset 2 and `probeGate` succeeds there, send `rename` once more and return its result.
2. Set `REPLACEMENT_LIMIT_MS = 30_000 // EGR-53` for the two calls together, with `deps.clock.after`. At the limit cancel the polling timers of `prepareNewGate` and `switchGates`, start no new command, do not wait for the command that runs, give `failure("time_limit", "the replacement needs more than 30 seconds")`, and call `rollBack`.
3. Export `rollBack`. Read both gates with `readGateState`: a `failure` ends with `failure("no_gate", <read message>)`; `unknown` gives `unknown` and removes nothing. Disconnect new gate from network if at offset 2; connect old gate at offset 2 if not there; start it if not running. If old gate is absent, keep both containers and use step 5's `no_gate` failure.
4. Call `probeGate` for old gate at offset 2 each 500 ms for at most 10 seconds; `no_answer` retries; `unknown` ends with `unknown` and removes nothing. Only after `success` and with new gate label `manamurl.workspace` exactly `input.workspaceId`, remove new gate with `stop --time 2` and `rm` (EGR-57); different label removes nothing (fact 21; see question).
5. If the old gate does not answer, keep the two containers and give `failure("no_gate", ...)`. M2-S4-T10 then reports the network fault.
6. The old gate has its old rules in its environment. Do not write rules into a gate that runs.
7. After `rollBack`, call `deps.notify` once: `cause` is the message of the first result; `rulesInEffect` is `oldRules` if `rollBack` gave `success`, else `undefined`. A successful replacement never calls it; the result of `notify` does not change the returned result.
8. The e2e test uses the shared workspace and destination of `tests/e2e/gate-replacement.test.ts` (`beforeAll`/`afterAll`, engine from `target.engine`, workspace removed before destination, Q-73) and makes no second workspace. A failed audit leaves the old gate and removes `newGate`; the test removes objects it makes.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `EGR-53 EGR-54 EGR-57: a failure of each step gives the old gate back` | `src/controller/network-access/gate-replacement.test.ts` | For each command of `prepareNewGate` and `switchGates` up to the probe at offset 2, in turn: a fault `failure("refused", "x")`. The model then has one gate with the name `gate`, offset 2, `running` and the old rules, and no `newGate`. `replaceGate` gives `refused`. |
| `EGR-53: more than 30 seconds stop the replacement` | same | `gate-check` of the new gate has the exit code 1 always. At `advance(29999)` the result is open. After 1 ms more: `failure` `time_limit`, one gate at offset 2 with the old rules. |
| `EGR-43: the person gets one notice` | same | Each trial of the first test calls `notify` one time with `cause` `x` and `rulesInEffect` equal to `oldRules`. A successful `replaceGate` does not call it, also after one failed `rename`. If the old gate does not answer, `rulesInEffect` is `undefined` and `newGate` is still there. |
| `EGR-54 EGR-57: a new gate that fails its audit goes away` | `tests/e2e/gate-replacement.test.ts` | `audit` gives `failure("audit_failed", "x")` on the real engine. After `replaceGate`: `readGateState` of `newGate` is absent, `http://listed.test/` prints `destination 80`, and `http://unlisted.test/` gets `403`. |

**Acceptance**

```sh
bun test src/controller/network-access/gate-replacement.test.ts
bun test tests/e2e/gate-replacement.test.ts
bun run check
```

Expected: `6 pass`, `0 fail`; `4 pass`, `0 fail` on the target `podman@local`; exit code 0.

**Done when**
- [ ] The rollback removes the new gate only after an answer of the old gate.

### M2-S4-T09 Continue a replacement after a lost answer

- Size: medium
- Depends on: M2-S4-T08
- Implements: EGR-55
- Read: docs/specs/isolation/network-access.md section 5 "Network reuse and gate replacement"
- Files: change `src/controller/network-access/gate-replacement.ts`; change `src/controller/network-access/gate-replacement.test.ts`; change `src/testing/object-model.ts`
- Gives:
  - `ObjectModel` in `src/testing/object-model.ts`: `type ObjectModel = { objects: ModelObject[]; answer(call: RecordedCall): Outcome<unknown, string>; fault(match: string, result: Outcome<never, string>, times?: number, effect?: boolean): void }`
- Uses:
  - `prepareNewGate` in `src/controller/network-access/gate-replacement.ts`: `prepareNewGate(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, ReplacementReason>>` (M2-S4-T06)
  - `switchGates` in `src/controller/network-access/gate-replacement.ts`: `switchGates(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, ReplacementReason>>` (M2-S4-T07)
  - `rollBack` in `src/controller/network-access/gate-replacement.ts`: `rollBack(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, "no_gate">>` (M2-S4-T08)
  - `replaceGate` in `src/controller/network-access/gate-replacement.ts`: `replaceGate(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, ReplacementReason>>` (M2-S4-T08)
  - `readGateState` in `src/controller/network-access/probe-gate.ts`: `readGateState(engine: HostEngine, gate: string, network: string): Promise<Outcome<Found<GateState>, string>>` (M2-S4-T05)
  - `makeObjectModel` in `src/testing/object-model.ts`: `makeObjectModel(): ObjectModel` (M2-S1-T10)
  - `makeRecordingEngine` in `src/testing/recording-engine.ts`: `makeRecordingEngine(answer: (call: RecordedCall) => Outcome<unknown, string>, facts?: Partial<HostEngineFacts>): RecordingEngine & { calls: RecordedCall[] }` (M2-S1-T01)
  - `TestClock` in `src/testing/test-clock.ts`: `class TestClock implements Clock { constructor(start: number); advance(ms: number): void }` (M0-S1-T08, source)

**Goal.** After a lost answer, the controller reads the two gates before it removes one.

**Steps**

1. In `object-model.ts`, add `effect` to `fault`. With `true`, the command changes the objects and then gives `result`: a lost answer after the effect. The default is `false`.
2. In `gate-replacement.ts`, send each command of `switchGates` and `rollBack` through one function `step(command, isDone)`. `isDone` looks at the values of `readGateState` for the two gates and says if the effect is there. A `success` or a `failure` of the command goes back unchanged; after an `unknown`, step 3 applies.
3. After `unknown` for a command, `step` reads the two gates. If the effect is there, it gives `success`. If it is not there, it gives `failure("refused", "the engine did not do <command>")`, and `replaceGate` goes to `rollBack`. A `failure` of the read goes back unchanged.
4. If this read is also `unknown`, `step` repeats it each 2 seconds of `deps.clock` up to the limit of `replaceGate`. It sends no command during this time. An `unknown` that remains at the limit goes to `replaceGate` as in step 6.
5. Before each `rm`, read the two gates with `readGateState`. The staying gate must run at offset 2; else send no `rm` and use M2-S4-T08 step 5's `no_gate` failure. The gate that goes must have label `manamurl.workspace` equal to `input.workspaceId` (fact 21); else send no `rm` and give `failure("name_in_use", "<name>: a container with this name belongs to a different workspace")`.
6. An `unknown` read follows step 4. If reads give `unknown` up to the limit, `replaceGate` gives `unknown` and calls `rollBack` only up to its first read. The two gates stay.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `EGR-55: no gate goes away before a read of the two gates` | `src/controller/network-access/gate-replacement.test.ts` | For each command of `replaceGate` in turn, one fault `unknown("timeout", "x")` with `effect` `true` and one with `false`. In `calls`, two `inspect` calls (one for each gate) are between the lost answer and the next `rm`. The end is one gate at offset 2 with the full old or the full new rules. |
| `EGR-55: a host that does not answer loses no gate` | same | From the first `network disconnect` on, each call gives `unknown`. Advance the `TestClock` in 2000 ms steps, awaiting the pending read after each, until 60000 ms: the result is `unknown`, and `calls` has no `rm` of the two gates. |

**Acceptance**

```sh
bun test src/controller/network-access/gate-replacement.test.ts
bun run check
```

Expected: `8 pass`, `0 fail`; exit code 0.

**Done when**
- [ ] Each `rm` of a gate comes after a read that shows the other gate at offset 2.
- [ ] No command is sent two times after a lost answer without a read between them.

### M2-S4-T09b Continue a replacement after an interruption

- Size: medium
- Depends on: M2-S4-T09
- Implements: EGR-56
- Read: docs/build/conventions.md section 5.4; docs/specs/isolation/network-access.md section 5 "Network reuse and gate replacement"
- Files: create `src/shared/records/gate-replacement.ts`; change `src/shared/records/all-kinds.ts`; create `src/controller/network-access/resume-replacement.ts`; create `src/controller/network-access/resume-replacement.test.ts`; create `src/testing/replacement-child.ts`; change `tests/e2e/gate-replacement.test.ts`
- Gives:
  - `gateReplacement` in `src/shared/records/gate-replacement.ts`: `const gateReplacement: RecordKind<{ workspaceId: string; operationId: string; projectId: string; network: string; subnet: string; image: string; newRules: GateRules; oldRules: GateRules; startedAt: number }>`
  - `startReplacement` in `src/controller/network-access/resume-replacement.ts`: `startReplacement(store: Store, deps: ReplacementDeps, operationId: string, input: ReplacementInput): Promise<Outcome<true, string>>`
  - `resumeReplacement` in `src/controller/network-access/resume-replacement.ts`: `resumeReplacement(store: Store, deps: ReplacementDeps, workspaceId: string): Promise<Outcome<true, string>>`
- Uses:
  - `Store` in `src/controller/store/store.ts`: `interface Store { get<T>(kind: RecordKind<T>, parts: readonly string[]): Found<T>; list<T>(kind: RecordKind<T>): readonly StoredRecord<T>[]; close(): Promise<void> } // put, transact, onWriteFailure, badRecords, deleteBadRecord and migration have member signatures` (M0-S2-T10)
  - `defineKind` in `src/shared/records/record-kind.ts`: `defineKind<T>(definition: { name: string; schema: z.ZodType<T>; key: (value: T) => readonly string[]; refs?: (value: T) => readonly RecordKey[] }): RecordKind<T>` (M0-S2-T01)
  - `ALL_RECORD_KINDS` in `src/shared/records/all-kinds.ts`: `const ALL_RECORD_KINDS: readonly RecordKind<unknown>[]` (M0-S3-T02)
  - `runOperation` in `src/controller/store/run-operation.ts`: `runOperation<T>(store: Store, clock: Clock, request: { id: string; method: string; object: string; paramsHash: string }, action: () => Promise<Outcome<T>>): Promise<Outcome<T>>` (M0-S2-T11)
  - `replaceGate` in `src/controller/network-access/gate-replacement.ts`: `replaceGate(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, ReplacementReason>>` (M2-S4-T08)
  - `rollBack` in `src/controller/network-access/gate-replacement.ts`: `rollBack(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, "no_gate">>` (M2-S4-T08)
  - `readGateState` in `src/controller/network-access/probe-gate.ts`: `readGateState(engine: HostEngine, gate: string, network: string): Promise<Outcome<Found<GateState>, string>>` (M2-S4-T05)
  - `probeGate` in `src/controller/network-access/probe-gate.ts`: `probeGate(engine: HostEngine, gate: string, network: string, address: string): Promise<Outcome<true, "no_answer">>` (M2-S4-T05)
  - `ReplacementDeps` in `src/controller/network-access/gate-replacement.ts`: `type ReplacementDeps = { engine: HostEngine; audit: Audit; clock: Clock; notify: (notice: GateNotice) => Promise<Outcome<true, string>> }` (M2-S4-T08)
  - `ReplacementInput` in `src/controller/network-access/gate-replacement.ts`: `type ReplacementInput = { workspaceId: string; projectId: string; network: string; subnet: string; image: string; newRules: GateRules; oldRules: GateRules }` (M2-S4-T06)
  - `openStore` in `src/controller/store/store.ts`: `openStore(options: StoreOptions): Promise<Outcome<Store, OpenRefusal>>` (M0-S2-T01b)
  - `TestClock` in `src/testing/test-clock.ts`: `class TestClock implements Clock { constructor(start: number); advance(ms: number): void }` (M0-S1-T08, source)

**Goal.** A controller that ends during a replacement leaves a record, and the next one ends with one gate and one complete set of rules.

**Steps**

1. In `src/shared/records/gate-replacement.ts`, make the kind with `defineKind({ name: "gateReplacement", schema, key: (value) => [value.workspaceId] })` (addition to the specification). The schema is a `z.strictObject` with the fields of `Gives`; `newRules` and `oldRules` use the `GateRules` union. Add the kind to `ALL_RECORD_KINDS`.
2. In `resume-replacement.ts`, export `startReplacement`. It calls `runOperation` with `id: operationId`, `method: "gate.replace"`, `object: input.workspaceId`, `paramsHash` from SHA-256 hex of `JSON.stringify(input)`. The action puts `gateReplacement` with input fields, `operationId` and `startedAt: deps.clock.now()`; a `failure`/`unknown` put returns it with no engine command.
3. `startReplacement` then calls `replaceGate(deps, input)` and deletes the record with `store.transact`/`tx.delete` after `success` or `failure`; after `unknown` it stays. A result other than `success` of the delete returns that result; return the `runOperation` result.
4. Export `resumeReplacement`. Without a record give `success(true)` and send no command. Else read both gates with `readGateState`; `unknown` gives `unknown` keeping the record; `failure` gives that failure keeping the record. It uses no memory of the earlier process.
5. If `newGate` has offset 2 and `probeGate` gives `success`, complete: remove old gate if present, rename new one. `no_answer` goes to step 5; `unknown` returns `unknown` keeping record. Check labels before remove/rename: absent/different gives `name_in_use` with source text and changes nothing (fact 21); other engine result returns it keeping record.
6. If only name `gate` is there and answers at offset 2, compare `rules` with `newRules`/`oldRules`; one match is `success`, else call `rollBack`. After `success`, delete it with `store.transact`/`tx.delete`. After `rollBack`, notify `{ workspaceId, cause: "the controller ended during the replacement", rulesInEffect: oldRules after success else undefined }`; result/record handling is in the question.
7. M2-S8-T06b calls `resumeReplacement` for each record when a host comes `online`. In `src/testing/replacement-child.ts`, write a program that opens the store and engine of its arguments, calls `startReplacement`, and prints each engine command before sending it; argument and line format are in the question.
8. The e2e test uses the shared workspace and destination of `tests/e2e/gate-replacement.test.ts` (`beforeAll`/`afterAll`, engine from `target.engine`, workspace removed before destination, Q-73). In `finally` remove `newGate` if still present; make no second workspace.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `EGR-56: an interruption after each step ends with one gate` | `src/controller/network-access/resume-replacement.test.ts` | For each command of `replaceGate` in turn, the engine throws after this command, and the record is still in the store. A new store from the same directory and `resumeReplacement` give `success`: one gate `gate` at offset 2 with exactly `newRules` or `oldRules`, no `newGate`, and no record. |
| `EGR-56: a repeat of the operation has no second effect` | same | Two calls of `startReplacement` with one `operationId` give equal results, and `calls` has one `create`. `resumeReplacement` without a record sends no command. |
| `EGR-56: a controller process that ends is continued by the next one` | `tests/e2e/gate-replacement.test.ts` | The test starts `src/testing/replacement-child.ts` and sends `SIGKILL` after the line with the second `network disconnect`. `resumeReplacement` in the test process gives `success`. `readGateState` of `gate` has offset 2, `newGate` is absent, and one of `http://listed.test/` and `http://unlisted.test/` prints `destination 80`. |

**Acceptance**

```sh
bun test src/controller/network-access/resume-replacement.test.ts
bun test tests/e2e/gate-replacement.test.ts
bun run check
```

Expected: `2 pass`, `0 fail`; `5 pass`, `0 fail` on the target `podman@local`; exit code 0.

**Done when**
- [ ] `resumeReplacement` reads only the store and the engine.
- [ ] The record `gateReplacement` is on disk before the first engine command.

### M2-S4-T10 Report a network fault of a running workspace

- Size: medium
- Depends on: M2-S4-T09b
- Implements: EGR-44
- Read: docs/specs/isolation/network-access.md section 4 "The replacement of a gate", last two paragraphs; docs/specs/workspaces/lifecycle.md LFC-54
- Files: create `src/controller/network-access/network-fault.ts`; create `src/controller/network-access/network-fault.test.ts`; create `tests/e2e/network-fault.test.ts`
- Gives:
  - `RouteState` in `src/controller/network-access/network-fault.ts`: `type RouteState = { fault: false } | { fault: true; cause: string }`
  - `checkRoute` in `src/controller/network-access/network-fault.ts`: `checkRoute(engine: HostEngine, input: { gate: string; network: string; address: string }): Promise<Outcome<RouteState, never>>`
  - `updateNetworkFault` in `src/controller/network-access/network-fault.ts`: `updateNetworkFault(store: Store, workspaceId: string, route: Outcome<RouteState, never>): Promise<Outcome<true, string>>`
  - `repairGate` in `src/controller/network-access/network-fault.ts`: `repairGate(engine: HostEngine, input: GateInput): Promise<Outcome<true, GateReason>>`
- Uses:
  - `readGateState` in `src/controller/network-access/probe-gate.ts`: `readGateState(engine: HostEngine, gate: string, network: string): Promise<Outcome<Found<GateState>, string>>` (M2-S4-T05)
  - `probeGate` in `src/controller/network-access/probe-gate.ts`: `probeGate(engine: HostEngine, gate: string, network: string, address: string): Promise<Outcome<true, "no_answer">>` (M2-S4-T05)
  - `createGate` in `src/controller/network-access/gate-container.ts`: `createGate(engine: HostEngine, input: GateInput): Promise<Outcome<true, GateReason>>` (M2-S3-T03)
  - `GateInput` in `src/controller/network-access/gate-container.ts`: `type GateInput = { name: string; network: string; subnet: string; offset: number; image: string; rules: GateRules; labels: Record<string, string> }` (M2-S3-T03)
  - `startContainer` in `src/controller/containers/create-container.ts`: `startContainer(engine: HostEngine, name: string): Promise<Outcome<true, HostEngineRefusal>>` (M2-S1-T05)
  - `Store` in `src/controller/store/store.ts`: `interface Store { get<T>(kind: RecordKind<T>, parts: readonly string[]): Found<T>; list<T>(kind: RecordKind<T>): readonly StoredRecord<T>[]; close(): Promise<void> } // put, transact, onWriteFailure, badRecords, deleteBadRecord and migration have member signatures` (M0-S2-T10)
  - `workspaceKind` in `src/shared/records/projects.ts`: `const workspaceKind: RecordKind<WorkspaceRecord>` (M0-S3-T02b)
  - `makeRecordingEngine` in `src/testing/recording-engine.ts`: `makeRecordingEngine(answer: (call: RecordedCall) => Outcome<unknown, string>, facts?: Partial<HostEngineFacts>): RecordingEngine & { calls: RecordedCall[] }` (M2-S1-T01)
  - `makeTestWorkspace` in `src/testing/workspace-target.ts`: `makeTestWorkspace(target: E2eTarget, change?: TestChange): Promise<TestWorkspace>` (M2-S1-T02)
  - `HostEngine` in `src/controller/containers/host-engine.ts`: `interface HostEngine { readonly facts: HostEngineFacts; read(args: string[]): EngineReply; change(args: string[], stdin?: string): EngineReply; run(args: string[], stdin?: string): ProgramReply; inspect(kind: ObjectKind, name: string): InspectReply; readHostFile(path: string): FileReply }` (M2-S1-T01)
  - `systemClock` in `src/shared/clock.ts`: `const systemClock: Clock` (M0-S1-T08)

**Goal.** The controller sees that the gate of a running workspace has no route, and keeps the state `running`.

**Steps**

1. In `network-fault.ts`, export `checkRoute`. It uses `readGateState` and `probeGate`. `success(ABSENT)` gives `the gate is absent`; found and `running: false` gives `the gate does not run`; running with `address` undefined or not `input.address` gives `the gate does not have its address`.
2. `probeGate` `failure` `no_answer` gives `the proxy of the gate does not answer`; its `success` gives `{ fault: false }`. An `unknown` read or probe gives `unknown`: not a fault and not the end of a fault. A `failure` of `readGateState` is handled as in the open question on this card.
3. Export `updateNetworkFault`. In one `transact`, read the `workspaceKind` record and put it again. For a fault, `networkFault` is `{ cause, at }`, with `at` of an earlier fault of the same cause, else `systemClock.now()`. `{ fault: false }` removes the field; `unknown` changes nothing (return in the question); a `failure`/`unknown` of `transact` goes back with its reason/message or cause/message.
4. `updateNetworkFault` never changes `state` of the record. A record that is absent gives `failure("absent", ...)`.
5. Export `repairGate`. Gate found and not running: call `startContainer`, return its result. Gate absent: call `createGate` with the input (which has the workspace rules), return its result. Gate runs: give `success(true)`. An `unknown` read ends with `unknown`; a read `failure` is handled as in the question on this card.
6. The caller (M2-S7) tries `repairGate` one time at each host check, then calls `checkRoute` and `updateNetworkFault`. A workspace in mode `open` has no gate and no check.
7. `tests/e2e/network-fault.test.ts` makes one workspace in a `try` part and calls `cleanup()` in `finally`; in `finally` remove any `newGate` first and leave `manamurl-out`/`manamurl-host` (fact 20). Let `projectId` be `${target.runId}aaaa`. Read the subnet from the network's `manamurl.subnet` label and the gate address as subnet offset 2.
8. Stop the gate with `engine.change(["stop", gate])`. `checkRoute` gives `the gate does not run`; `State.Running` of the main container is true. Call `repairGate` with public rules and labels of the workspace with role `egress`. Poll `checkRoute` for at most 10 seconds until `{ fault: false }`; a `CONNECT 169.254.169.254:80` through the gate gets `403`.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `EGR-44: a fault does not change the stored state` | `src/controller/network-access/network-fault.test.ts` | With a real store and a workspace record with `state` `running`: for each of the four causes, `checkRoute` with `makeRecordingEngine` gives the exact text, and after `updateNetworkFault` the record has `networkFault.cause` with this text, a number as `networkFault.at` and `state` `running`. After `{ fault: false }`, `networkFault` is absent. |
| `EGR-44: an unknown read keeps the earlier value` | same | `inspect` with `unknown` gives `unknown`. `updateNetworkFault` with it changes neither a record with a fault nor one without. |
| `EGR-44: a stopped gate gives a fault and its start ends it` | `tests/e2e/network-fault.test.ts` | After `stop` of the gate: `checkRoute` gives `the gate does not run`, and `State.Running` of the main container is `true`. After `repairGate`: `checkRoute` gives `{ fault: false }` in at most 10 seconds, and `CONNECT 169.254.169.254:80` through the gate gets `403`. |

**Acceptance**

```sh
bun test src/controller/network-access/network-fault.test.ts
bun test tests/e2e/network-fault.test.ts
bun run check
```

Expected: `2 pass`, `0 fail`; `1 pass`, `0 fail` on the target `podman@local`; exit code 0.

**Done when**
- [ ] `network-fault.ts` has no write of the stored state.

**Out of scope.** The display in the clients (table Carried). The regular host check that calls the function (M2-S7).

### M2-S4-T11 Show the limits of each network mode

- Size: medium
- Depends on: M2-S4-T10
- Implements: TST-14
- Read: docs/specs/quality/testing.md section 4 "What the lifecycle tests prove"
- Files: create `tests/e2e/network-limits.test.ts`; change `src/testing/test-destination.ts`
- Gives:
  - `startPrivateDestination` in `src/testing/test-destination.ts`: `startPrivateDestination(target: E2eTarget): Promise<TestDestination>`
- Uses:
  - `startTestDestination` in `src/testing/test-destination.ts`: `startTestDestination(target: E2eTarget): Promise<TestDestination>` (M2-S3-T01)
  - `TestDestination` in `src/testing/test-destination.ts`: `type TestDestination = { address: string; network: string; attach(container: string): Promise<void>; log(): Promise<string[]>; cleanup(): Promise<void> }` (M2-S3-T01)
  - `makeTestWorkspace` in `src/testing/workspace-target.ts`: `makeTestWorkspace(target: E2eTarget, change?: TestChange): Promise<TestWorkspace>` (M2-S1-T02)
  - `TestChange` in `src/testing/workspace-target.ts`: `type TestChange = { remove?: string[]; add?: string[]; profile?: string; id?: string; projectId?: string; displayName?: string; network?: WorkspaceNetworkInput }` (M2-S3-T10b)
  - `workspaceNames` in `src/controller/data-model/object-names.ts`: `workspaceNames(id: string): { main: string; network: string; gate: string; newGate: string; engine: string; codeVolume: string; homeVolume: string; engineVolume: string; ownerVolume: string }` (M2-S1-T08)
  - `E2eTarget` in `src/testing/e2e-target.ts`: `type E2eTarget = { name: string; engine: EngineAccess; home: string; settings: Record<string, unknown>; runId: string; cleanup(): Promise<void> }` (M1-S1-T12)
  - `TestWorkspace` in `src/testing/workspace-target.ts`: `type TestWorkspace = { engine: HostEngine; id: string; name: string; images: { workspace: string; helper: string }; targets: AuditTarget[]; exec(argv: string[], user?: string): Promise<ProgramResult>; replace(): Promise<void>; cleanup(): Promise<void> }` (M2-S3-T10b)

**Goal.** One table test proves for each mode which connections succeed, and proves that it can see a missing control.

**Steps**

1. In `test-destination.ts`, export `startPrivateDestination`. It is the same container as `startTestDestination`, named `manamurl-private-<runId>`, on a bridge network with a random `/28` in `10.214.0.0/16` (not the `10.213.0.0/16` range of fact 22) and alias `private.test`. Its `TestDestination` has `address`, `network`, `attach`, `log`, `cleanup`; `cleanup` removes container then network.
2. In the test file, write one function `request(workspace, url, direct)`. It runs `curl --silent --show-error --output /dev/null --write-out '%{http_code}' --connect-timeout 5` as user `59000:59000`, with `--noproxy '*'` for a direct request and `--proxytunnel` for ports 443, 8443 and 25.
3. `request` gives `permitted` for `200`, and `refused` for a proxy answer `403` or, for a direct request, exit code 7. Each other result, also a time limit, throws with the output.
4. The rows for `open`: direct request to the test destination and private destination is `permitted`. For `public`: `listed.test` on 80, 443, 8443 is `permitted`; `listed.test:25`, `private.test:80`, the private address, `169.254.169.254` and direct request to the test destination are `refused`.
5. The rows for `allowlist` with rules `listed.test` and `private.test`: `listed.test` on 80 and 443 is `permitted`; `listed.test:8443`, `unlisted.test:80`, the numeric address of the test destination, `private.test:80` and a direct request are `refused`.
6. In `beforeAll`, make one test destination, one private destination, and workspaces `open` (`{ mode: "open" }`), `public` (`{ mode: "public", rules: { mode: "public" } }`), `allowlist` (`{ mode: "allowlist", rules: { mode: "allowlist", allow: ["listed.test", "private.test"] } }`). Attach both destinations to both gates and the open main container (fact 17). Make no more containers in tests.
7. Add two rows without the control. In the open main container (network without `--internal`), a direct request to the test destination is `permitted`. Run `curl --silent --show-error --noproxy '*' --output /dev/null --write-out '%{http_code}' --connect-timeout 5 http://<private address>/` in the public gate container with `engine.run(["exec", gateName, "curl", ...])`: it prints `200`.
8. In `afterAll`, remove the three workspaces first, then the private destination, then the test destination; keep the target engine from `target.engine` in a variable set in `beforeAll`. Both tests share these objects, the target closes after the file `afterAll` (Q-73), and each test removes only objects it makes. Leave `manamurl-out` and `manamurl-host` (fact 20).

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| `TST-14: a workspace connects only to the addresses that its mode permits` | `tests/e2e/network-limits.test.ts` | The 2 rows for `open`, the 8 rows for `public` and the 7 rows for `allowlist` give the results of steps 4 and 5. The test compares the number of rows with 17. |
| `TST-14: the test sees a missing control` | same | The two rows of step 7 give `permitted` and `200`. |

**Acceptance**

```sh
bun test tests/e2e/network-limits.test.ts
bun run check
```

Expected: `2 pass`, `0 fail` on the target `podman@local`; exit code 0.

**Done when**
- [ ] Each row has an expected result in the table; no row is skipped.
- [ ] `git diff` shows no change in `addresses.ts`.

**Common mistakes.** The name `private.test` must resolve in the gate. If it does not, the answer is `502`, and the row must fail.

### M2-S4-T12 Add the demonstration of the sprint

- Size: medium
- Depends on: M2-S4-T11
- Implements: none
- Read: docs/build/conventions.md section 8
- Files: create `scripts/dev/demo-m2-s4.ts`
- Gives: none
- Uses:
  - `makeTestWorkspace` in `src/testing/workspace-target.ts`: `makeTestWorkspace(target: E2eTarget, change?: TestChange): Promise<TestWorkspace>` (M2-S1-T02)
  - `startTestDestination` in `src/testing/test-destination.ts`: `startTestDestination(target: E2eTarget): Promise<TestDestination>` (M2-S3-T01)
  - `replaceGate` in `src/controller/network-access/gate-replacement.ts`: `replaceGate(deps: ReplacementDeps, input: ReplacementInput): Promise<Outcome<true, ReplacementReason>>` (M2-S4-T08)
  - `ReplacementDeps` in `src/controller/network-access/gate-replacement.ts`: `type ReplacementDeps = { engine: HostEngine; audit: Audit; clock: Clock; notify: (notice: GateNotice) => Promise<Outcome<true, string>> }` (M2-S4-T08)
  - `checkRoute` in `src/controller/network-access/network-fault.ts`: `checkRoute(engine: HostEngine, input: { gate: string; network: string; address: string }): Promise<Outcome<RouteState, never>>` (M2-S4-T10)
  - `repairGate` in `src/controller/network-access/network-fault.ts`: `repairGate(engine: HostEngine, input: GateInput): Promise<Outcome<true, GateReason>>` (M2-S4-T10)
  - `updateNetworkFault` in `src/controller/network-access/network-fault.ts`: `updateNetworkFault(store: Store, workspaceId: string, route: Outcome<RouteState, never>): Promise<Outcome<true, string>>` (M2-S4-T10)
  - `openStore` in `src/controller/store/store.ts`: `openStore(options: StoreOptions): Promise<Outcome<Store, OpenRefusal>>` (M0-S2-T01b)
  - `ALL_RECORD_KINDS` in `src/shared/records/all-kinds.ts`: `const ALL_RECORD_KINDS: readonly RecordKind<unknown>[]` (M0-S3-T02)
  - `systemClock` in `src/shared/clock.ts`: `const systemClock: Clock` (M0-S1-T08)
  - `workspaceKind` in `src/shared/records/projects.ts`: `const workspaceKind: RecordKind<WorkspaceRecord>` (M0-S3-T02b)
  - `workspaceNames` in `src/controller/data-model/object-names.ts`: `workspaceNames(id: string): { main: string; network: string; gate: string; newGate: string; engine: string; codeVolume: string; homeVolume: string; engineVolume: string; ownerVolume: string }` (M2-S1-T08)

**Goal.** One script shows a gate replacement, a failed replacement and a network fault.

**Steps**

1. Create the script. It makes a target value in the same way as "scripts/dev/demo-m2-s1.ts" (`name`, `engine`, `home`, `settings`, `runId`, `cleanup`), a store with `openStore({ stateDirectory: <its home>, kinds: ALL_RECORD_KINDS, clock: systemClock })`, and one `startTestDestination`. Let `projectId` be `${target.runId}aaaa`.
2. In a `finally` part close the store, remove any `newGate` whose `manamurl.workspace` label is the workspace id, call `cleanup()` of the workspace then of the destination, and remove the temporary home directory. Leave `manamurl-out` and `manamurl-host` (fact 20).
3. Step 1: start a workspace with mode `allowlist` and `listed.test`, and attach the destination to its gate (fact 17). Print answers through the gate for `listed.test` (`destination 80`) and `unlisted.test` (`403`). Set `oldRules = { mode: "allowlist", allow: ["listed.test"] }` and `newRules = { mode: "allowlist", allow: ["unlisted.test"] }`.
4. Step 2: call `replaceGate` with `newRules`; its `audit` attaches the new gate to the destination before the real audit, whose `kernelReport` gives `failure("refused", "not used")`. Print each engine command and both answers: `403` for `listed.test` and `destination 80` for `unlisted.test`.
5. Step 3: call `replaceGate` with `newRules` and image `localhost/manamurl/absent:0`. Print the notice: `rulesInEffect` must equal `newRules` (`unlisted.test`). Print one answer for `unlisted.test`: `destination 80`.
6. Step 4: `store.put(workspaceKind, ...)` a record of the workspace with `state` `running` and the schema's fields (`id`, `name`, `projectId`, `hostId` `local`, `role` `independent`, `agentStartMark` `none`, `branch` `main`, `baseCommit` 40 zeros, `startSettings` `{}`, `archived`/`pinned` false). Read the network subnet from label `manamurl.subnet`; the gate address is subnet offset 2.
7. Stop gate with `engine.change(["stop", names.gate])`; call `checkRoute(names.gate, names.network, gate address)` then `updateNetworkFault`; print `state` and fault cause. `repairGate` gets `names.gate`, `names.network`, subnet, offset 2, `workspace.images.workspace`, `newRules`, labels `manamurl.managed=1`, `manamurl.workspace=workspace.id`, `manamurl.project=projectId`, `manamurl.role=egress`.
8. Call `repairGate`, poll `checkRoute` at most 10 seconds until `{ fault: false }`, call `updateNetworkFault`, print `state` and no fault. Step 5: call `workspace.replace()`; print network id from `engine.inspect("network", names.network)` before and after (must equal). Print `STEP <n> OK: <text>` after each step and `M2-S4 DEMO PASSED` last; exit 1 at first different result.

**Tests**

| Test name | File | Asserts |
| --- | --- | --- |
| (none) | | The commands of Acceptance show the result. |

**Acceptance**

```sh
bun scripts/dev/demo-m2-s4.ts
bun run check
```

Expected: five lines `STEP 1 OK` to `STEP 5 OK`, the last line `M2-S4 DEMO PASSED`; exit code 0.

**Done when**
- [ ] The script contacts no server outside this machine.
- [ ] No container with the suffix `-gate-new` stays after the script.

## Carried

| Requirement | What is left | Target sprint |
| --- | --- | --- |
| EGR-42 | The comparison of the option `isolated` on a real Docker engine. | M3-S14 |
| EGR-43 | The command line shows the notice with the failure and the rules in effect. | M3-S15 |
| EGR-43 | The window shows the notice with the failure and the rules in effect. | M4-S13 |
| EGR-44 | The command line shows `running` and the network fault. | M3-S15 |
| EGR-44 | The window shows `running` and the network fault. | M4-S12 |
| TST-14 | The lifecycle tests on a Docker engine. | M3-S14 |

## Not by test

None.

## Sprint check

```sh
bun run check
bun run test:e2e
bun run trace M2-S4
```

Expected: Each of the three commands exits with 0. The trace prints `0 requirements without a test`.

## Demonstration

```sh
bun scripts/dev/demo-m2-s4.ts
```

Expected: `STEP 1 OK` to `STEP 5 OK`. In step 2, the two answers change places. In step 3, the old rule stays in effect. In step 4, the state is `running` each time. The last line is `M2-S4 DEMO PASSED`.

## Skills

Baseline for each task: `obra/superpowers/test-driven-development`, `obra/superpowers/verification-before-completion`.
Sprint list: `mattpocock/skills/tdd`, `mattpocock/skills/codebase-design`, `EveryInc/compound-engineering-plugin/ce-simplify-code`, `obra/superpowers/systematic-debugging`

| Task | Skills | Why |
| --- | --- | --- |
| M2-S4-T01 | `mattpocock/skills/codebase-design`, `mattpocock/skills/tdd` | Adds the RequestHead parser seam and checks refusals through real proxy sockets. |
| M2-S4-T02 | `mattpocock/skills/tdd` | Rewrites HTTP request heads and proves forwarding through a real server. |
| M2-S4-T03 | `EveryInc/compound-engineering-plugin/ce-simplify-code`, `mattpocock/skills/tdd` | Moves byte copying into a tunnel seam and proves TLS bytes over real sockets. |
| M2-S4-T04 | `mattpocock/skills/tdd` | Reuses networks only when all properties match and checks reuse on a real engine. |
| M2-S4-T05 | `mattpocock/skills/tdd` | Checks gate state and probing with real proxy sockets and gate checks. |
| M2-S4-T06 | `mattpocock/skills/codebase-design`, `mattpocock/skills/tdd` | Adds replacement input and dependency types, then prepares a new gate on a real engine. |
| M2-S4-T07 | `mattpocock/skills/tdd` | Moves the address to the new gate and checks traffic and offsets on a real engine. |
| M2-S4-T08 | `mattpocock/skills/tdd` | Restores the old gate after each failure and verifies rollback on a real engine. |
| M2-S4-T09 | none | Continues gate replacement around lost answers through an object-model fault. |
| M2-S4-T09b | `mattpocock/skills/codebase-design`, `mattpocock/skills/tdd` | Adds the persisted replacement seam and resumes it across restarts and a real engine. |
| M2-S4-T10 | `mattpocock/skills/tdd` | Proves route checks and faults keep stored network state on a real engine. |
| M2-S4-T11 | `mattpocock/skills/tdd` | Tests permitted connections for every network mode on a real engine. |
| M2-S4-T12 | `obra/superpowers/systematic-debugging` | Runs the network replacement demonstration and traces failures until it passes. |
