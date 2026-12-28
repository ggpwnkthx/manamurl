import { expect, test } from "bun:test";
import { systemIdSource } from "./id-source";

test("randomId has the length and the characters", () => {
  const ids = new Set<string>();
  for (let index = 0; index < 1000; index++) {
    const id = systemIdSource.randomId(12);
    expect(id).toMatch(/^[a-z0-9]{12}$/);
    ids.add(id);
  }
  expect(ids.size).toBe(1000);
});
