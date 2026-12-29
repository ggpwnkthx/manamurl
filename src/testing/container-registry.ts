import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Bug } from "../shared/bug";
import { makeTar } from "../shared/tar";
import { type DownloadServer, startDownloadServer } from "./download-server";

export type PushedImage = {
  digest: string;
  manifestPath: string;
  layerPath: string;
};

export type ContainerRegistry = {
  address: string;
  server: DownloadServer;
  push(name: string, tag: string, files: Record<string, string>): PushedImage;
  remove(name: string, digest: string): void;
  engineEnvironment(): Record<string, string>;
  stop(): Promise<void>;
};

const ENCODER = new TextEncoder();
const MANIFEST_MEDIA_TYPE = "application/vnd.oci.image.manifest.v1+json";
const CONFIG_MEDIA_TYPE = "application/vnd.oci.image.config.v1+json";
const LAYER_MEDIA_TYPE = "application/vnd.oci.image.layer.v1.tar";

function sha256Digest(bytes: Uint8Array): string {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}

function architecture(): string {
  switch (process.arch) {
    case "x64":
      return "amd64";
    case "arm64":
      return "arm64";
    default:
      throw new Bug(`the processor architecture ${process.arch} is not supported`);
  }
}

function manifestPath(name: string, reference: string): string {
  return `/v2/${name}/manifests/${reference}`;
}

function blobPath(name: string, digest: string): string {
  return `/v2/${name}/blobs/${digest}`;
}

export async function startContainerRegistry(): Promise<ContainerRegistry> {
  const server = await startDownloadServer();
  const address = new URL(server.url).host;
  const directory = mkdtempSync(join(tmpdir(), "manamurl-registry-"));

  server.serve("/v2/", ENCODER.encode("{}"));

  return {
    address,
    server,
    push(name, tag, files) {
      const layer = makeTar(
        Object.entries(files).map(([path, contents]) => ({
          path,
          mode: 0o644,
          contents: ENCODER.encode(contents),
        })),
      );
      const layerDigest = sha256Digest(layer);
      const layerLocation = blobPath(name, layerDigest);
      server.serve(layerLocation, layer, { "Content-Type": LAYER_MEDIA_TYPE });

      const config = ENCODER.encode(
        JSON.stringify({
          architecture: architecture(),
          os: "linux",
          config: {},
          rootfs: { type: "layers", diff_ids: [layerDigest] },
        }),
      );
      const configDigest = sha256Digest(config);
      server.serve(blobPath(name, configDigest), config, { "Content-Type": CONFIG_MEDIA_TYPE });

      const manifest = ENCODER.encode(
        JSON.stringify({
          schemaVersion: 2,
          mediaType: MANIFEST_MEDIA_TYPE,
          config: {
            mediaType: CONFIG_MEDIA_TYPE,
            digest: configDigest,
            size: config.byteLength,
          },
          layers: [
            {
              mediaType: LAYER_MEDIA_TYPE,
              digest: layerDigest,
              size: layer.byteLength,
            },
          ],
        }),
      );
      const digest = sha256Digest(manifest);
      const headers = {
        "Content-Type": MANIFEST_MEDIA_TYPE,
        "Docker-Content-Digest": digest,
      };
      const digestLocation = manifestPath(name, digest);
      server.serve(digestLocation, manifest, headers);
      server.serve(manifestPath(name, tag), manifest, headers);

      return { digest, manifestPath: digestLocation, layerPath: layerLocation };
    },
    remove(name, digest) {
      server.remove(manifestPath(name, digest));
    },
    engineEnvironment() {
      const path = join(directory, "registries.conf");
      writeFileSync(path, `[[registry]]\nlocation = "${address}"\ninsecure = true\n`);
      return { CONTAINERS_REGISTRIES_CONF: path };
    },
    async stop() {
      try {
        await server.stop();
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    },
  };
}
