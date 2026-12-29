import { assertNever, Bug } from "../../shared/bug";
import type { Found, Outcome } from "../../shared/outcome";
import { failure, success, unknown } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { type ProjectRecord, projectKind } from "../../shared/records/projects";
import { isIdentifierUsed } from "../data-model/reserve";
import type { Store } from "../store/store";

export type StoredProject = ProjectRecord & { id: string };

export type ProjectChange = (
  old: ProjectRecord,
  otherNames: string[],
) => Outcome<ProjectRecord, string>;

export type ProjectInput = Omit<ProjectRecord, "id">;

export interface ProjectRecords {
  list(): StoredProject[];
  get(id: string): Found<StoredProject>;
  add(
    id: string,
    make: (names: string[]) => Outcome<ProjectInput, string>,
  ): Promise<Outcome<StoredProject, string>>;
  update(id: string, change: ProjectChange): Promise<Outcome<StoredProject, string>>;
}

export function openProjectRecords(store: Store): ProjectRecords {
  function list(): StoredProject[] {
    return store.list(projectKind).map((stored) => stored.value);
  }

  function get(id: string): Found<StoredProject> {
    return store.get(projectKind, [id]);
  }

  async function add(
    id: string,
    make: (names: string[]) => Outcome<ProjectInput, string>,
  ): Promise<Outcome<StoredProject, string>> {
    let saved: StoredProject | undefined;
    const result = await store.transact<string>((tx) => {
      if (isIdentifierUsed(tx, projectKind, id, ALL_RECORD_KINDS)) {
        return failure("key_in_use", `The identifier ${id} is in use.`);
      }
      const names = tx.list(projectKind).map((stored) => stored.value.name);
      const input = make(names);
      switch (input.kind) {
        case "success": {
          const record: StoredProject = { ...input.value, id };
          tx.put(projectKind, record);
          saved = record;
          return success(true);
        }
        case "failure":
          return failure(input.reason, input.message, input.externalText);
        case "unknown":
          return unknown(input.cause, input.message, input.externalText);
        default:
          return assertNever(input);
      }
    });
    switch (result.kind) {
      case "success":
        if (saved === undefined) {
          throw new Bug("add did not write a project");
        }
        return success(saved);
      case "failure":
        return failure(result.reason, result.message, result.externalText);
      case "unknown":
        return unknown(result.cause, result.message, result.externalText);
      default:
        return assertNever(result);
    }
  }

  async function update(
    id: string,
    change: ProjectChange,
  ): Promise<Outcome<StoredProject, string>> {
    let saved: StoredProject | undefined;
    const result = await store.transact<string>((tx) => {
      const existing = tx.get(projectKind, [id]);
      if (!existing.found) {
        return failure("not_found", `There is no project ${id}.`);
      }
      const otherNames = tx
        .list(projectKind)
        .filter((stored) => stored.value.id !== id)
        .map((stored) => stored.value.name);
      const next = change(existing.item, otherNames);
      switch (next.kind) {
        case "success": {
          const record: StoredProject = { ...next.value, id };
          tx.put(projectKind, record);
          saved = record;
          return success(true);
        }
        case "failure":
          return failure(next.reason, next.message, next.externalText);
        case "unknown":
          return unknown(next.cause, next.message, next.externalText);
        default:
          return assertNever(next);
      }
    });
    switch (result.kind) {
      case "success":
        if (saved === undefined) {
          throw new Bug("update did not write a project");
        }
        return success(saved);
      case "failure":
        return failure(result.reason, result.message, result.externalText);
      case "unknown":
        return unknown(result.cause, result.message, result.externalText);
      default:
        return assertNever(result);
    }
  }

  return { list, get, add, update };
}
