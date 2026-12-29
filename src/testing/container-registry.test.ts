import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { startContainerRegistry } from "./container-registry";

function sha256(bytes: Uint8Array): string {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}

test("TST-60: the registry gives the same manifest by tag and by digest", async () => {
  const registry = await startContainerRegistry();
  try {
    const name = "manamurl-test/same-manifest";
    const tag = "1";
    const pushed = registry.push(name, tag, { "hello.txt": "hello" });

    const byTag = await fetch(`http://${registry.address}/v2/${name}/manifests/${tag}`);
    const byDigest = await fetch(`http://${registry.address}${pushed.manifestPath}`);
    const tagBody = new Uint8Array(await byTag.arrayBuffer());
    const digestBody = new Uint8Array(await byDigest.arrayBuffer());
    expect(tagBody).toEqual(digestBody);
    expect(sha256(tagBody)).toBe(pushed.digest);

    const manifest = JSON.parse(new TextDecoder().decode(tagBody)) as {
      config: { digest: string };
      layers: { digest: string }[];
    };
    const configPath = `/v2/${name}/blobs/${manifest.config.digest}`;
    const layerPath = `/v2/${name}/blobs/${manifest.layers[0]?.digest ?? ""}`;
    const configResponse = await fetch(`http://${registry.address}${configPath}`);
    const layerResponse = await fetch(`http://${registry.address}${layerPath}`);
    expect(configResponse.status).toBe(200);
    expect(layerResponse.status).toBe(200);
  } finally {
    await registry.stop();
  }
});

test("TST-60: a moved tag keeps the old digest", async () => {
  const registry = await startContainerRegistry();
  try {
    const name = "manamurl-test/moved-tag";
    const tag = "1";
    const first = registry.push(name, tag, { "hello.txt": "first" });
    const second = registry.push(name, tag, { "hello.txt": "second" });
    expect(second.digest).not.toBe(first.digest);

    const tagResponse = await fetch(`http://${registry.address}/v2/${name}/manifests/${tag}`);
    expect(tagResponse.headers.get("docker-content-digest")).toBe(second.digest);

    const oldDigestResponse = await fetch(`http://${registry.address}${first.manifestPath}`);
    expect(oldDigestResponse.status).toBe(200);
  } finally {
    await registry.stop();
  }
});
