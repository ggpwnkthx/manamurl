import { expect, test } from "bun:test";
import { chooseName } from "./project-name";

test("PRJ-7: a name of a person that is in use is refused", () => {
  const result = chooseName(
    { fromPerson: "shop", source: { kind: "directory", path: "/srv/other" } },
    ["shop"],
  );
  expect(result.kind).toBe("failure");
  if (result.kind === "failure") {
    expect(result.reason).toBe("name_in_use");
    expect(result.message).toContain("shop");
  }
});

test("PRJ-8: a name from the source address gets a number", () => {
  const source = { kind: "git" as const, address: "https://git.example/a/shop.git" };
  expect(chooseName({ source }, [])).toEqual({ kind: "success", value: "shop" });
  expect(chooseName({ source }, ["shop", "shop-2"])).toEqual({
    kind: "success",
    value: "shop-3",
  });
});
