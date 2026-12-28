import type { StoreFaults } from "./faults";
import type { Migration } from "./migrations";
import type { OpenRefusal } from "./store";

export type StoreRow = {
  kind: string;
  key: string;
  value: string;
  revision: number;
};

export type StoreWrite = {
  kind: string;
  key: string;
  value: string | null;
  revision: number;
};

export type ToWorker =
  | {
      type: "open";
      path: string;
      version: number;
      migrations: readonly Migration[];
      time: number;
      faults?: StoreFaults;
    }
  | {
      type: "commit";
      id: number;
      writes: StoreWrite[];
      faults?: StoreFaults;
      flag: SharedArrayBuffer;
    }
  | { type: "close" };

export type FromWorker =
  | {
      type: "opened";
      rows: StoreRow[];
      revision: number;
      migration?: { from: number; to: number };
    }
  | { type: "open_refused"; reason: OpenRefusal; message: string }
  | { type: "committed"; id: number }
  | { type: "cancelled"; id: number }
  | { type: "refused"; id: number; message: string }
  | { type: "closed" };
