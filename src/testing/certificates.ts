import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runProgram } from "./run-program";

export type TestAuthority = { certificate: string; key: string };
export type TestCertificate = { certificate: string; key: string; authorityPem: string };

async function runOpenSsl(argv: string[], cwd: string): Promise<void> {
  const result = await runProgram(argv, { cwd });
  if (result.kind === "success") {
    if (result.value.exitCode !== 0) {
      throw new Error(result.value.stderr);
    }
    return;
  }
  throw new Error(result.message);
}

export async function makeTestAuthority(): Promise<TestAuthority> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-authority-"));
  try {
    await runOpenSsl(
      [
        "openssl",
        "req",
        "-x509",
        "-newkey",
        "ec",
        "-pkeyopt",
        "ec_paramgen_curve:prime256v1",
        "-nodes",
        "-days",
        "2",
        "-subj",
        "/CN=Manamurl test authority",
        "-addext",
        "keyUsage=critical,keyCertSign",
        "-keyout",
        "ca.key",
        "-out",
        "ca.crt",
      ],
      directory,
    );
    const certificate = await readFile(join(directory, "ca.crt"), "utf8");
    const key = await readFile(join(directory, "ca.key"), "utf8");
    return { certificate, key };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function makeTestCertificate(
  authority: TestAuthority,
  host: "127.0.0.1" | "localhost" = "127.0.0.1",
): Promise<TestCertificate> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-certificate-"));
  try {
    await writeFile(join(directory, "ca.crt"), authority.certificate);
    await writeFile(join(directory, "ca.key"), authority.key);
    const subjectAltName = host === "localhost" ? "DNS:localhost" : "IP:127.0.0.1";
    await writeFile(join(directory, "ext.txt"), `subjectAltName=${subjectAltName}\n`);

    await runOpenSsl(
      [
        "openssl",
        "req",
        "-newkey",
        "ec",
        "-pkeyopt",
        "ec_paramgen_curve:prime256v1",
        "-nodes",
        "-subj",
        `/CN=${host}`,
        "-keyout",
        "server.key",
        "-out",
        "server.csr",
      ],
      directory,
    );
    await runOpenSsl(
      [
        "openssl",
        "x509",
        "-req",
        "-in",
        "server.csr",
        "-CA",
        "ca.crt",
        "-CAkey",
        "ca.key",
        "-CAcreateserial",
        "-days",
        "2",
        "-extfile",
        "ext.txt",
        "-out",
        "server.crt",
      ],
      directory,
    );

    const certificate = await readFile(join(directory, "server.crt"), "utf8");
    const key = await readFile(join(directory, "server.key"), "utf8");
    return { certificate, key, authorityPem: authority.certificate };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
