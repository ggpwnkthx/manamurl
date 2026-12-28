import { describe, expect, test } from "bun:test";
import { createClientStorage, type StorageBackend } from "./client-storage";

function mapBackend(): { backend: StorageBackend; map: Map<string, string> } {
  const map = new Map<string, string>();
  const backend: StorageBackend = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    key: (index) => [...map.keys()][index] ?? null,
    get length() {
      return map.size;
    },
  };
  return { backend, map };
}

describe("client storage", () => {
  test("DAT-41: the client storage writes only preferences and unsent text", () => {
    const { backend, map } = mapBackend();
    const storage = createClientStorage(backend);

    storage.setViewPreference("size", "2");
    storage.setUnsentText("prompt", "x");

    expect([...map.keys()].sort()).toEqual(["draft.prompt", "view.size"]);
    expect(storage.viewPreference("size")).toEqual({ found: true, item: "2" });
    expect(storage.unsentText("prompt")).toEqual({ found: true, item: "x" });
  });

  test("DAT-41: clear removes only the keys of Manamurl", () => {
    const { backend, map } = mapBackend();
    const storage = createClientStorage(backend);

    storage.setViewPreference("size", "2");
    storage.setUnsentText("prompt", "x");
    backend.setItem("other", "keep");

    storage.clear();

    expect([...map.keys()]).toEqual(["other"]);
  });
});
