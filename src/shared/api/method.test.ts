import { expect, test } from "bun:test";
import { z } from "zod";
import { Bug } from "../bug";
import { defineMethod, type MethodDefinition } from "./method";

test("API-11: a method name is defined one time", () => {
  const definition: MethodDefinition = {
    name: "test.twice",
    class: "read",
    params: z.object({}),
    result: z.unknown(),
    what: "The test method failed.",
  };
  defineMethod(definition);
  expect(() => defineMethod(definition)).toThrow(Bug);
  expect(() => defineMethod(definition)).toThrow("The method test.twice is defined two times.");
});
