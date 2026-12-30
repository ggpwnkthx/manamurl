import { expect, test } from "bun:test";
import { workspaceNames } from "../data-model/object-names";
import { engineContainerSpec, MINIMUM_ENGINE_PROCESSES } from "./engine-container";

const IMAGE = "localhost/manamurl-test/engine:test";

test("NST-7 NST-8 NST-9 NST-10: the engine container has only its mounts", () => {
  const id = "aaaaaa";
  const names = workspaceNames(id);
  const spec = engineContainerSpec({
    workspaceId: id,
    projectId: "bbbbbb",
    image: IMAGE,
    processLimit: 512,
    gateAddress: undefined,
  });
  expect(spec.volumes).toEqual([
    { name: names.codeVolume, at: "/workspace", readOnly: false },
    { name: names.engineVolume, at: "/storage", readOnly: false },
  ]);
  expect(spec.tmpfs).toEqual([{ at: "/run" }, { at: "/tmp" }]);
  const text = JSON.stringify(spec);
  expect(text).not.toContain(names.homeVolume);
  expect(text).not.toContain(names.ownerVolume);
  expect(text).not.toContain(".sock");

  const other = engineContainerSpec({
    workspaceId: "cccccc",
    projectId: "bbbbbb",
    image: IMAGE,
    processLimit: 512,
    gateAddress: undefined,
  });
  expect(spec.volumes[1]?.name).not.toBe(other.volumes[1]?.name);
});

test("NST-12: the process limit is at least 2048", () => {
  const limits = [512, 4096].map((processLimit) =>
    engineContainerSpec({
      workspaceId: "aaaaaa",
      projectId: "bbbbbb",
      image: IMAGE,
      processLimit,
      gateAddress: undefined,
    }),
  );
  expect(MINIMUM_ENGINE_PROCESSES).toBe(2048);
  expect(limits[0]?.limits).toEqual({ processes: 2048 });
  expect(limits[1]?.limits).toEqual({ processes: 4096 });
});

test("NST-1 NST-2: the engine container shares only the network", () => {
  const id = "aaaaaa";
  const names = workspaceNames(id);
  const spec = engineContainerSpec({
    workspaceId: id,
    projectId: "bbbbbb",
    image: IMAGE,
    processLimit: 512,
    gateAddress: undefined,
  });
  expect(spec.network).toEqual({ kind: "container", name: names.main });
  expect(spec.name).not.toBe(names.main);
});

test("EGR-9 EGR-10: the engine container has the proxy variables", () => {
  const withGate = engineContainerSpec({
    workspaceId: "aaaaaa",
    projectId: "bbbbbb",
    image: IMAGE,
    processLimit: 512,
    gateAddress: "10.213.0.2",
  });
  expect(withGate.env.HTTPS_PROXY).toBe("http://10.213.0.2:3128");
  expect(withGate.env.NO_PROXY).toBe("localhost,127.0.0.1,::1");

  const withoutGate = engineContainerSpec({
    workspaceId: "aaaaaa",
    projectId: "bbbbbb",
    image: IMAGE,
    processLimit: 512,
    gateAddress: undefined,
  });
  expect(withoutGate.env).toEqual({});
});
