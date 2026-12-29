import { expect, test } from "bun:test";
import { X509Certificate } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeTestAuthority, makeTestCertificate } from "./certificates";
import { servePackage, startDownloadServer } from "./download-server";
import { runProgram } from "./run-program";

const encoder = new TextEncoder();

test("the server serves, refuses and changes a byte", async () => {
  const server = await startDownloadServer();
  try {
    server.serve("/x", encoder.encode("abc"));

    const normal = await runProgram(["curl", "-sS", `${server.url}/x`]);
    expect(normal.kind).toBe("success");
    if (normal.kind === "success") {
      expect(normal.value.exitCode).toBe(0);
      expect(normal.value.stdout).toBe("abc");
    }

    server.setMode({ kind: "status", status: 401 });
    const refused = await runProgram([
      "curl",
      "-sS",
      "--write-out",
      "%{http_code}",
      `${server.url}/x`,
    ]);
    expect(refused.kind).toBe("success");
    if (refused.kind === "success") {
      expect(refused.value.stdout).toBe("401");
    }

    server.setMode({ kind: "change_one_byte", path: "/x" });
    const changed = await runProgram(["curl", "-sS", `${server.url}/x`]);
    expect(changed.kind).toBe("success");
    if (changed.kind === "success") {
      expect(changed.value.stdout).toBe("abb");
    }
  } finally {
    await server.stop();
  }
});

test("a package has the hash that npm uses", async () => {
  const server = await startDownloadServer();
  const directory = await mkdtemp(join(tmpdir(), "manamurl-download-"));
  try {
    const name = "@oven/bun-linux-x64";
    const version = "1.0.0";
    const pkg = servePackage(server, name, version, {
      "bin/bun": "#!/bin/sh\necho bun\n",
    });
    const file = join(directory, "package.tgz");
    const download = await runProgram([
      "curl",
      "-sS",
      "-o",
      file,
      `${server.url}/${name}/-/${name.slice(name.lastIndexOf("/") + 1)}-${version}.tgz`,
    ]);
    expect(download.kind).toBe("success");
    if (download.kind === "success") {
      expect(download.value.exitCode).toBe(0);
    }
    const hash = await runProgram([
      "sh",
      "-c",
      'openssl dgst -sha512 -binary "$1" | openssl base64 -A',
      "sh",
      file,
    ]);
    expect(hash.kind).toBe("success");
    if (hash.kind === "success") {
      expect(hash.value.exitCode).toBe(0);
      expect(pkg.integrity).toBe(`sha512-${hash.value.stdout.trim()}`);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
    await server.stop();
  }
});

test("a certificate is valid only with its authority", async () => {
  const authority = await makeTestAuthority();
  const certificate = await makeTestCertificate(authority);
  const directory = await mkdtemp(join(tmpdir(), "manamurl-certificate-"));
  const server = await startDownloadServer({ tls: certificate });
  try {
    server.serve("/x", encoder.encode("abc"));
    const caFile = join(directory, "ca.crt");
    await writeFile(caFile, certificate.authorityPem);

    const trusted = await runProgram(["curl", "-sS", "--cacert", caFile, `${server.url}/x`]);
    expect(trusted.kind).toBe("success");
    if (trusted.kind === "success") {
      expect(trusted.value.exitCode).toBe(0);
    }

    const untrusted = await runProgram(["curl", "-sS", `${server.url}/x`]);
    expect(untrusted.kind).toBe("success");
    if (untrusted.kind === "success") {
      expect(untrusted.value.exitCode).toBe(60);
    }
  } finally {
    await server.stop();
    await rm(directory, { recursive: true, force: true });
  }
});

test("the server records each request", async () => {
  const server = await startDownloadServer();
  try {
    server.serve("/a", encoder.encode("a"));
    server.serve("/b", encoder.encode("b"));
    await runProgram(["curl", "-sS", `${server.url}/a`]);
    await runProgram(["curl", "-sS", `${server.url}/b`]);
    expect(server.requests().map((entry) => entry.path)).toEqual(["/a", "/b"]);
  } finally {
    await server.stop();
  }
});

test("a test certificate can name localhost", async () => {
  const authority = await makeTestAuthority();
  const certificate = await makeTestCertificate(authority, "localhost");
  const parsed = new X509Certificate(certificate.certificate);
  expect(parsed.checkHost("localhost")).toBe("localhost");
  expect(parsed.checkIP("127.0.0.1")).toBeUndefined();
});
