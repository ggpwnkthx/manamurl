import { expect, test } from "bun:test";
import { createHash, randomBytes } from "node:crypto";
import { openHostStream } from "./host-command";

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`The promise did not settle within ${ms} ms.`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

test("TRN-27: a stream carries bytes in the two directions", async () => {
  const input = new Uint8Array(randomBytes(1024 * 1024));
  const expected = createHash("sha256").update(input).digest("hex");
  const stream = openHostStream({ kind: "local" }, ["cat"]);
  const chunks: Uint8Array[] = [];
  let received = 0;
  let resolveBytes!: () => void;
  const allBytes = new Promise<void>((resolve) => {
    resolveBytes = resolve;
  });
  let endCalls = 0;
  let resolveEnd!: (cause: string) => void;
  const ended = new Promise<string>((resolve) => {
    resolveEnd = resolve;
  });

  stream.onBytes((bytes) => {
    chunks.push(bytes);
    received += bytes.byteLength;
    if (received >= input.byteLength) {
      resolveBytes();
    }
  });
  stream.onEnd((cause) => {
    endCalls += 1;
    resolveEnd(cause);
  });
  stream.write(input);

  try {
    await withTimeout(allBytes, 10000);
    stream.kill();
    await withTimeout(ended, 10000);
    const output = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
    expect(createHash("sha256").update(output).digest("hex")).toBe(expected);
    expect(endCalls).toBe(1);
  } finally {
    stream.kill();
  }
});

test("TRN-27: the end of a stream has its cause", async () => {
  const failing = openHostStream({ kind: "local" }, ["sh", "-c", "echo x >&2; exit 3"]);
  const causes: string[] = [];
  const ended = new Promise<string>((resolve) => {
    failing.onEnd((cause) => {
      causes.push(cause);
      resolve(cause);
    });
  });
  await withTimeout(ended, 10000);
  expect(causes).toEqual(["exit code 3: x"]);

  const large = openHostStream({ kind: "local" }, [
    "sh",
    "-c",
    "head -c 100000 /dev/zero | tr '\\0' '\\n' >&2; echo x >&2; exit 3",
  ]);
  const largeCauses: string[] = [];
  const largeEnded = new Promise<string>((resolve) => {
    large.onEnd((cause) => {
      largeCauses.push(cause);
      resolve(cause);
    });
  });
  await withTimeout(largeEnded, 10000);
  expect(largeCauses).toEqual(["exit code 3: x"]);

  const endedStream = openHostStream({ kind: "local" }, ["sh", "-c", "exit 0"]);
  const endedStreamEnd = new Promise<string>((resolve) => {
    endedStream.onEnd((cause) => resolve(cause));
  });
  await withTimeout(endedStreamEnd, 10000);
  expect(() => endedStream.write(new Uint8Array([1, 2, 3]))).not.toThrow();

  const absent = openHostStream({ kind: "local" }, ["/absent/program"]);
  const absentCauses: string[] = [];
  const absentEnded = new Promise<string>((resolve) => {
    absent.onEnd((cause) => {
      absentCauses.push(cause);
      resolve(cause);
    });
  });
  await withTimeout(absentEnded, 10000);
  expect(absentCauses.length).toBe(1);
  expect(absentCauses[0]).toContain("/absent/program");
});
