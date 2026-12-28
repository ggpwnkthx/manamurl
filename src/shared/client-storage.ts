import { ABSENT, type Found, found } from "./outcome";

export type StorageBackend = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
};

export interface ClientStorage {
  viewPreference(name: string): Found<string>;
  setViewPreference(name: string, value: string): void;
  unsentText(field: string): Found<string>;
  setUnsentText(field: string, text: string): void;
  clear(): void;
}

export function createClientStorage(backend: StorageBackend): ClientStorage {
  return {
    viewPreference(name) {
      const value = backend.getItem(`view.${name}`);
      return value === null ? ABSENT : found(value);
    },
    setViewPreference(name, value) {
      backend.setItem(`view.${name}`, value);
    },
    unsentText(field) {
      const value = backend.getItem(`draft.${field}`);
      return value === null ? ABSENT : found(value);
    },
    setUnsentText(field, text) {
      const key = `draft.${field}`;
      if (text === "") {
        backend.removeItem(key);
      } else {
        backend.setItem(key, text);
      }
    },
    clear() {
      const keys: string[] = [];
      for (let index = 0; index < backend.length; index += 1) {
        const key = backend.key(index);
        if (key !== null && (key.startsWith("view.") || key.startsWith("draft."))) {
          keys.push(key);
        }
      }
      for (const key of keys) {
        backend.removeItem(key);
      }
    },
  };
}
