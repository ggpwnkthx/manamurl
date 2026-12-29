import { z } from "zod";
import pinsJson from "../../../images/pins.json";

export type PinnedPackage = { name: string; integrity: string };

export type Pins = {
  osImage: { name: string; digest: string };
  packages: {
    node: { version: string; x86_64: PinnedPackage; arm64: PinnedPackage };
    bun: { version: string; x86_64: PinnedPackage; arm64: PinnedPackage };
    npm: { version: string; name: string; integrity: string };
  };
};

const digestSchema = z.string().regex(/^sha256:[0-9a-f]{64}$/);
const integritySchema = z.string().regex(/^sha512-[A-Za-z0-9+/]{86}==$/);
const versionSchema = z.string().regex(/^\d+\.\d+\.\d+$/);
const pinnedPackageSchema = z.object({
  name: z.string(),
  integrity: integritySchema,
});

export const pinsSchema = z.object({
  osImage: z.object({
    name: z.string(),
    digest: digestSchema,
  }),
  packages: z.object({
    node: z.object({
      version: versionSchema,
      x86_64: pinnedPackageSchema,
      arm64: pinnedPackageSchema,
    }),
    bun: z.object({
      version: versionSchema,
      x86_64: pinnedPackageSchema,
      arm64: pinnedPackageSchema,
    }),
    npm: z.object({
      version: versionSchema,
      name: z.string(),
      integrity: integritySchema,
    }),
  }),
});

export const PINS: Pins = pinsSchema.parse(pinsJson);

export const DEFAULT_OS_IMAGE = `${PINS.osImage.name}@${PINS.osImage.digest}`;
