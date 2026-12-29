export type HostObjectEnd = {
  object: string;
  kind: "image" | "volume";
  result: "removed" | "stays";
  cause?: string;
};
