import { assertNever, Bug } from "../../shared/bug";
import type { IdSource } from "../../shared/id-source";
import type { Found, Outcome } from "../../shared/outcome";
import { failure, success, unknown } from "../../shared/outcome";
import { type HostRecord, hostKind } from "../../shared/records/hosts";
import { createHostRecord } from "../data-model/create";
import { removeHostRecords } from "../data-model/remove-others";
import type { Store, StoreRefusal } from "../store/store";

export const LOCAL_HOST_ID = "local";
export const DEFAULT_MAX_WORKSPACES = 20; // PRF-28, L-14

export type HostStoreRefusal =
  StoreRefusal | "local_host" | "absent" | "in_use" | "name_in_use" | "no_free_identifier";

export type HostResult<T> = Promise<Outcome<T, HostStoreRefusal>>;

export interface HostRecords {
  list(): HostRecord[];
  get(id: string): Found<HostRecord>;
  add(record: Omit<HostRecord, "id">): HostResult<HostRecord>;
  update(
    id: string,
    change: (old: HostRecord) => HostRecord,
    options?: { requested: boolean },
  ): HostResult<HostRecord>;
  remove(id: string): HostResult<true>;
}

export function openHostRecords(store: Store, ids: IdSource): HostRecords {
  return {
    list(): HostRecord[] {
      return store.list(hostKind).map((stored) => stored.value);
    },

    get(id: string): Found<HostRecord> {
      return store.get(hostKind, [id]);
    },

    add(record: Omit<HostRecord, "id">): HostResult<HostRecord> {
      return createHostRecord(store, ids, record);
    },

    async update(
      id: string,
      change: (old: HostRecord) => HostRecord,
      options?: { requested: boolean },
    ): HostResult<HostRecord> {
      let updated: HostRecord | null = null;
      const result = await store.transact<"absent">((tx) => {
        const existing = tx.get(hostKind, [id]);
        if (!existing.found) {
          return failure("absent", `there is no host ${id}`);
        }
        const candidate = change(existing.item);
        if (candidate.id !== id) {
          throw new Bug(`the change of host ${id} changed its identifier to ${candidate.id}`);
        }
        tx.put(hostKind, candidate);
        updated = candidate;
        return success(true);
      }, options);
      switch (result.kind) {
        case "success":
          if (updated === null) {
            throw new Bug("the updated host is missing");
          }
          return success(updated);
        case "failure":
          return failure(result.reason, result.message, result.externalText);
        case "unknown":
          return unknown(result.cause, result.message, result.externalText);
        default:
          return assertNever(result);
      }
    },

    async remove(id: string): HostResult<true> {
      if (id === LOCAL_HOST_ID) {
        return failure("local_host", "this machine cannot be removed");
      }
      const result = await removeHostRecords(store, id);
      switch (result.kind) {
        case "success":
          return success(true);
        case "failure":
          return failure(result.reason, result.message, result.externalText);
        case "unknown":
          return unknown(result.cause, result.message, result.externalText);
        default:
          return assertNever(result);
      }
    },
  };
}

export async function ensureLocalHost(store: Store): Promise<Outcome<HostRecord, StoreRefusal>> {
  let local: HostRecord | null = null;
  const result = await store.transact<never>((tx) => {
    const existing = tx.get(hostKind, [LOCAL_HOST_ID]);
    if (existing.found) {
      local = existing.item;
      return success(true);
    }
    let name = "This machine";
    for (const stored of tx.list(hostKind)) {
      if (stored.value.id !== LOCAL_HOST_ID && stored.value.name.toLowerCase() === "this machine") {
        name = "This machine-2";
        break;
      }
    }
    const candidate: HostRecord = {
      id: LOCAL_HOST_ID,
      name,
      logins: true,
      maxWorkspaces: DEFAULT_MAX_WORKSPACES,
    };
    tx.put(hostKind, candidate);
    local = candidate;
    return success(true);
  });
  switch (result.kind) {
    case "success":
      if (local === null) {
        throw new Bug("the local host is missing");
      }
      return success(local);
    case "failure":
      return failure(result.reason, result.message, result.externalText);
    case "unknown":
      return unknown(result.cause, result.message, result.externalText);
    default:
      return assertNever(result);
  }
}
