import { expect, test } from "bun:test";
import { DEFAULT_GLOBAL_SETTINGS } from "../../shared/global-settings";
import { failure } from "../../shared/outcome";
import { DEFAULT_OS_IMAGE } from "./pins";
import { productBuild } from "./product-build";

test("IMG-18: an absent certificate file gives its path", async () => {
  const result = await productBuild(
    {
      ...DEFAULT_GLOBAL_SETTINGS,
      build: { ...DEFAULT_GLOBAL_SETTINGS.build, caFile: "/absent/ca.pem" },
    },
    [],
    "x86_64",
  );
  expect(result).toEqual(
    failure("file_not_readable", "The certificate file /absent/ca.pem is not readable."),
  );
});

test("IMG-18: the build values come from the settings", async () => {
  const result = await productBuild(
    {
      ...DEFAULT_GLOBAL_SETTINGS,
      baseImage: "registry.example/ubuntu:1",
      build: { network: "host", registry: "http://127.0.0.1:9" },
    },
    [],
    "arm64",
  );
  expect(result.kind).toBe("success");
  if (result.kind === "success") {
    expect(result.value.settings.osImage).toBe("registry.example/ubuntu:1");
    expect(result.value.settings.network).toBe("host");
    expect(result.value.settings.registry).toBe("http://127.0.0.1:9");
    expect(result.value.settings.certificates).toEqual([]);
  }

  const defaultResult = await productBuild(DEFAULT_GLOBAL_SETTINGS, [], "x86_64");
  expect(defaultResult.kind).toBe("success");
  if (defaultResult.kind === "success") {
    expect(defaultResult.value.settings.osImage).toBe(DEFAULT_OS_IMAGE);
  }
});
