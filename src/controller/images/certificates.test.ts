import { expect, test } from "bun:test";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { baseImageDefinition } from "./base-image";
import { readCertificateFile } from "./certificates";
import { DEFAULT_OS_IMAGE, PINS } from "./pins";

const FIRST_BLOCK = "-----BEGIN CERTIFICATE-----\nfirst\n-----END CERTIFICATE-----";
const SECOND_BLOCK = "-----BEGIN CERTIFICATE-----\nsecond\n-----END CERTIFICATE-----";

async function withTemporaryFile(
  contents: string,
  run: (path: string) => Promise<void>,
  mode?: number,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-certificates-"));
  try {
    const path = join(directory, "ca.pem");
    await writeFile(path, contents);
    if (mode !== undefined) {
      await chmod(path, mode);
    }
    await run(path);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("IMG-18: an absent certificate file stops before the build", async () => {
  const absentPath = "/nonexistent/ca.pem";
  const absent = await readCertificateFile(absentPath);
  expect(absent.kind).toBe("failure");
  if (absent.kind === "failure") {
    expect(absent.reason).toBe("file_not_readable");
    expect(absent.message).toContain(absentPath);
  }

  await withTemporaryFile(
    `${FIRST_BLOCK}\n`,
    async (path) => {
      const unreadable = await readCertificateFile(path);
      expect(unreadable.kind).toBe("failure");
      if (unreadable.kind === "failure") {
        expect(unreadable.reason).toBe("file_not_readable");
        expect(unreadable.message).toContain(path);
      }
    },
    0o000,
  );
});

test("IMG-17: each certificate is one file of the definition", async () => {
  await withTemporaryFile(`${FIRST_BLOCK}\n${SECOND_BLOCK}\n`, async (path) => {
    const read = await readCertificateFile(path);
    expect(read.kind).toBe("success");
    if (read.kind === "success") {
      expect(read.value).toEqual([FIRST_BLOCK, SECOND_BLOCK]);
      const definition = baseImageDefinition(
        {
          osImage: DEFAULT_OS_IMAGE,
          registry: "https://npm.example",
          certificates: read.value,
          processor: "x86_64",
        },
        PINS,
      );
      const paths = definition.files.map((file) => file.path);
      expect(paths).toContain("certificates/manamurl-1.crt");
      expect(paths).toContain("certificates/manamurl-2.crt");
      const first = definition.files.find((file) => file.path === "certificates/manamurl-1.crt");
      const second = definition.files.find((file) => file.path === "certificates/manamurl-2.crt");
      expect(first?.mode).toBe(0o644);
      expect(second?.mode).toBe(0o644);
      expect(new TextDecoder().decode(first?.contents)).toBe(FIRST_BLOCK);
      expect(new TextDecoder().decode(second?.contents)).toBe(SECOND_BLOCK);
    }
  });

  await withTemporaryFile(`${FIRST_BLOCK}\n-----BEGIN PRIVATE KEY-----\nkey\n`, async (path) => {
    const read = await readCertificateFile(path);
    expect(read.kind).toBe("failure");
    if (read.kind === "failure") {
      expect(read.reason).toBe("no_certificate");
    }
  });
});
