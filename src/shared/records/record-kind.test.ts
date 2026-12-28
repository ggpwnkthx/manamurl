import { expect, test } from "bun:test";
import { z } from "zod";
import { defineKind, type RecordKind } from "./record-kind";

type NoteRecord = {
  readonly id: string;
  readonly number: number;
  readonly owner: string;
};

const noteSchema = z.object({
  id: z.string(),
  number: z.number(),
  owner: z.string(),
});

test("defineKind gives the key and the references of a value", () => {
  const noteKind = defineKind<NoteRecord>({
    name: "note",
    schema: noteSchema,
    key: (value) => [value.id, String(value.number)],
    refs: (value) => [{ kind: "owner", parts: [value.owner] }],
  });

  const value: NoteRecord = { id: "a", number: 7, owner: "o" };
  expect(noteKind.key(value)).toEqual(["a", "7"]);
  expect(noteKind.refs(value)).toEqual([{ kind: "owner", parts: ["o"] }]);
});

test("a kind without references gives an empty list", () => {
  const valueSchema = z.object({ id: z.string() });
  const valueKind = defineKind<{ readonly id: string }>({
    name: "value",
    schema: valueSchema,
    key: (value) => [value.id],
  });

  expect(valueKind.refs({ id: "a" })).toEqual([]);
});

test("kinds of different types go into one list", () => {
  const a = defineKind<NoteRecord>({
    name: "note",
    schema: noteSchema,
    key: (value) => [value.id, String(value.number)],
  });
  const b = defineKind<{ readonly id: string }>({
    name: "other",
    schema: z.object({ id: z.string() }),
    key: (value) => [value.id],
  });

  const list: readonly RecordKind<unknown>[] = [a, b];
  expect(list.map((kind) => kind.name)).toEqual(["note", "other"]);
});
