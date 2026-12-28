export type StoreFaults = {
  failAtWrite?: number;
  killAtWrite?: number;
  refuseCommit?: boolean;
  delayMs?: number;
  pause?: SharedArrayBuffer;
};
