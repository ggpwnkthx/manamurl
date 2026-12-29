import type { ImageType } from "./image-type";

export type PruneResult = {
  removed: { name: string; type: ImageType }[];
  failed: { name: string; type: ImageType; known: boolean; cause: string }[];
};
