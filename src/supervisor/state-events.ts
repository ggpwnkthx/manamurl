import type { StateChanges, StateEventData } from "../shared/link/state-event";

function sameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  if (typeof left !== "object" || left === null || typeof right !== "object" || right === null) {
    return false;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }
    for (let index = 0; index < left.length; index++) {
      if (!sameValue(left[index], right[index])) {
        return false;
      }
    }
    return true;
  }
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord);
  const rightKeys = Object.keys(rightRecord);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }
  for (const key of leftKeys) {
    if (!Object.hasOwn(rightRecord, key)) {
      return false;
    }
    if (!sameValue(leftRecord[key], rightRecord[key])) {
      return false;
    }
  }
  return true;
}

export class StateEvents {
  private readonly instance: string;
  private readonly send: (name: string, data: StateEventData) => void;
  private revisionValue = 0;
  private readonly last = new Map<string, Map<string, unknown>>();

  constructor(instance: string, send: (name: string, data: StateEventData) => void) {
    this.instance = instance;
    this.send = send;
  }

  publish(name: string, values: ReadonlyMap<string, unknown>): void {
    const previous = this.last.get(name) ?? new Map<string, unknown>();
    const set: Record<string, unknown> = {};
    const removed: string[] = [];
    for (const [key, value] of values) {
      if (!previous.has(key) || !sameValue(previous.get(key), value)) {
        set[key] = value;
      }
    }
    for (const key of previous.keys()) {
      if (!values.has(key)) {
        removed.push(key);
      }
    }
    this.last.set(name, new Map(values));
    if (Object.keys(set).length === 0 && removed.length === 0) {
      return;
    }
    this.emit(name, { set, removed });
  }

  announce(name: string, fields: Record<string, unknown>): void {
    this.emit(name, { set: fields, removed: [] });
  }

  revision(): number {
    return this.revisionValue;
  }

  private emit(name: string, changes: StateChanges): void {
    this.revisionValue += 1;
    this.send(name, {
      instance: this.instance,
      revision: this.revisionValue,
      changes,
    });
  }
}
