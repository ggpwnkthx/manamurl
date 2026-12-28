import { ABSENT, type Found, failure, found, type Outcome, success } from "../../shared/outcome";
import { parseSecret, type Secret } from "../../shared/secret";
import { readPrivateFile, writePrivateFile } from "../data-model/private-file";
import type { SecretRegistry } from "../diagnostics/redact";

export type PrivateValuesRefusal = "not_readable" | "damaged" | "not_writable";

export interface PrivateValues {
  get(key: string): Promise<Outcome<Found<Secret>, PrivateValuesRefusal>>;
  set(key: string, value: Secret): Promise<Outcome<true, PrivateValuesRefusal>>;
  delete(key: string): Promise<Outcome<true, PrivateValuesRefusal>>;
}

function damaged(path: string): Outcome<never, "damaged"> {
  return failure("damaged", `${path} is not a JSON object of texts`);
}

export function openPrivateValues(path: string, registry: SecretRegistry): PrivateValues {
  let last: Promise<void> = Promise.resolve();

  function inOrder<T>(work: () => Promise<T>): Promise<T> {
    const result = last.then(work, work);
    last = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async function load(): Promise<Outcome<Map<string, string>, PrivateValuesRefusal>> {
    const read = await readPrivateFile(path);
    if (read.kind === "failure") {
      return failure("not_readable", read.message);
    }
    if (read.kind === "unknown") {
      return failure("not_readable", read.message);
    }
    if (!read.value.found) {
      return success(new Map());
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(read.value.item);
    } catch {
      return damaged(path);
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return damaged(path);
    }

    const values = new Map<string, string>();
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value !== "string") {
        return damaged(path);
      }
      values.set(key, value);
      const secret = parseSecret(value);
      if (secret.kind === "success") {
        registry.add(secret.value);
      }
    }
    return success(values);
  }

  async function write(values: Map<string, string>): Promise<Outcome<true, PrivateValuesRefusal>> {
    const written = await writePrivateFile(path, JSON.stringify(Object.fromEntries(values)));
    if (written.kind !== "success") {
      return failure("not_writable", written.message);
    }
    return success(true);
  }

  return {
    get(key: string): Promise<Outcome<Found<Secret>, PrivateValuesRefusal>> {
      return inOrder(async () => {
        const loaded = await load();
        if (loaded.kind !== "success") {
          return loaded;
        }
        const text = loaded.value.get(key);
        if (text === undefined) {
          return success(ABSENT);
        }
        const secret = parseSecret(text);
        if (secret.kind !== "success") {
          return damaged(path);
        }
        registry.add(secret.value);
        return success(found(secret.value));
      });
    },

    set(key: string, value: Secret): Promise<Outcome<true, PrivateValuesRefusal>> {
      return inOrder(async () => {
        registry.add(value);
        const loaded = await load();
        if (loaded.kind !== "success") {
          return loaded;
        }
        loaded.value.set(key, value.reveal());
        return write(loaded.value);
      });
    },

    delete(key: string): Promise<Outcome<true, PrivateValuesRefusal>> {
      return inOrder(async () => {
        const loaded = await load();
        if (loaded.kind !== "success") {
          return loaded;
        }
        loaded.value.delete(key);
        return write(loaded.value);
      });
    },
  };
}
