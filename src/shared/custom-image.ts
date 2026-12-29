export type StoredCustomImage = {
  name: string;
  digest: string;
  at: number;
};

export function customImageLine(image: StoredCustomImage): string {
  return `${image.name} ${image.digest} (from ${new Date(image.at).toISOString()})`;
}
