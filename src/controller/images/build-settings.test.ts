import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_GLOBAL_SETTINGS } from "../../shared/global-settings";
import { makeTestAuthority } from "../../testing/certificates";
import { buildSettingsOf } from "./build-settings";
import { DEFAULT_OS_IMAGE } from "./pins";

test("IMG-15: the settings of the person go into the build", async () => {
  const baseImage = `r.example/ubuntu@sha256:${"1".repeat(64)}`;
  const settings = {
    ...DEFAULT_GLOBAL_SETTINGS,
    baseImage,
    build: { network: "host", registry: "https://npm.example" },
  };
  const result = await buildSettingsOf(settings, "x86_64");
  expect(result.kind).toBe("success");
  if (result.kind === "success") {
    expect(result.value.osImage).toBe(baseImage);
    expect(result.value.network).toBe("host");
    expect(result.value.registry).toBe("https://npm.example");
    expect(result.value.processor).toBe("x86_64");
    expect(result.value.certificates).toEqual([]);
  }

  const defaultResult = await buildSettingsOf(DEFAULT_GLOBAL_SETTINGS, "arm64");
  expect(defaultResult.kind).toBe("success");
  if (defaultResult.kind === "success") {
    expect(defaultResult.value.osImage).toBe(DEFAULT_OS_IMAGE);
    expect("network" in defaultResult.value).toBe(false);
    expect(defaultResult.value.certificates).toEqual([]);
  }
});

test("IMG-18: an absent certificate file gives a failure with its path", async () => {
  const absentPath = "/nonexistent/ca.pem";
  const absent = await buildSettingsOf(
    {
      ...DEFAULT_GLOBAL_SETTINGS,
      build: { ...DEFAULT_GLOBAL_SETTINGS.build, caFile: absentPath },
    },
    "x86_64",
  );
  expect(absent.kind).toBe("failure");
  if (absent.kind === "failure") {
    expect(absent.reason).toBe("file_not_readable");
    expect(absent.message).toContain(absentPath);
  }

  const authority = await makeTestAuthority();
  const directory = await mkdtemp(join(tmpdir(), "manamurl-build-settings-"));
  try {
    const path = join(directory, "ca.pem");
    await writeFile(path, authority.certificate);
    const read = await buildSettingsOf(
      {
        ...DEFAULT_GLOBAL_SETTINGS,
        build: { ...DEFAULT_GLOBAL_SETTINGS.build, caFile: path },
      },
      "x86_64",
    );
    expect(read.kind).toBe("success");
    if (read.kind === "success") {
      expect(read.value.certificates).toHaveLength(1);
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
