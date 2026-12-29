import { expect, test } from "bun:test";
import type { ImageDefinition } from "./build";
import { imageName, isManamurlImageName } from "./image-name";

const encoder = new TextEncoder();

function baseDefinition(): ImageDefinition {
  return {
    type: "base",
    files: [
      { path: "usr/local/bin/tool", mode: 0o755, contents: encoder.encode("tool v1") },
      { path: "etc/ssl/certs/company.pem", mode: 0o644, contents: encoder.encode("cert v1") },
    ],
    args: {
      OS_IMAGE: "ubuntu:26.04@sha256:aaaa",
      NODE_VERSION: "24.0.0",
      REGISTRY: "https://registry.npmjs.org",
      FROM_IMAGE: "localhost/manamurl/base:old",
    },
    labels: { "manamurl.source": "one" },
    network: "host",
  };
}

test("IMG-20: each build input changes the name", () => {
  const variants: ImageDefinition[] = [];

  const base = baseDefinition();
  variants.push(base);

  variants.push({
    ...base,
    files: [
      {
        path: base.files[0]?.path ?? "",
        mode: base.files[0]?.mode ?? 0,
        contents: encoder.encode("tool v2"),
      },
      base.files[1] ?? { path: "", mode: 0, contents: new Uint8Array() },
    ],
  });

  variants.push({
    ...base,
    files: [
      {
        path: base.files[0]?.path ?? "",
        mode: 0o644,
        contents: base.files[0]?.contents ?? new Uint8Array(),
      },
      base.files[1] ?? { path: "", mode: 0, contents: new Uint8Array() },
    ],
  });

  variants.push({
    ...base,
    files: [
      {
        path: "usr/local/bin/tool2",
        mode: base.files[0]?.mode ?? 0,
        contents: base.files[0]?.contents ?? new Uint8Array(),
      },
      base.files[1] ?? { path: "", mode: 0, contents: new Uint8Array() },
    ],
  });

  for (const argName of ["OS_IMAGE", "NODE_VERSION", "REGISTRY", "FROM_IMAGE"] as const) {
    variants.push({
      ...base,
      args: { ...base.args, [argName]: `${base.args[argName]}-changed` },
    });
  }

  variants.push({
    ...base,
    files: [
      base.files[0] ?? { path: "", mode: 0, contents: new Uint8Array() },
      {
        path: base.files[1]?.path ?? "",
        mode: base.files[1]?.mode ?? 0,
        contents: encoder.encode("cert v2"),
      },
    ],
  });

  variants.push({ ...base, network: "bridge" });
  variants.push({ ...base, labels: { "manamurl.source": "two" } });
  variants.push({ ...base, type: "harness" });

  const names = variants.map(imageName);
  expect(names.length).toBe(12);
  expect(new Set(names).size).toBe(12);
});

test("IMG-20: the sequence of the inputs has no effect", () => {
  const base = baseDefinition();
  const reordered: ImageDefinition = {
    ...base,
    files: [...base.files].reverse(),
    args: Object.fromEntries(Object.entries(base.args).reverse()),
    labels: Object.fromEntries(Object.entries(base.labels).reverse()),
  };

  expect(imageName(reordered)).toBe(imageName(base));
});

test("IMG-20: the name has its form", () => {
  const base = baseDefinition();
  expect(isManamurlImageName(imageName(base))).toBe(true);
  expect(isManamurlImageName(`docker.io/manamurl/base:${"a".repeat(32)}`)).toBe(false);
  expect(isManamurlImageName("localhost/manamurl/base:latest")).toBe(false);
});
