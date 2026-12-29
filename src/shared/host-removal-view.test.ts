import { expect, test } from "bun:test";
import { type HostObjectEnd, hostRemovalLines } from "./host-removal-view";

test("HST-60: the lines name the object, the host and the cause", () => {
  const ends: HostObjectEnd[] = [{ object: "v", kind: "volume", result: "stays", cause: "c" }];
  expect(hostRemovalLines("h", ends)).toEqual(["stays on h: volume v: c"]);
  expect(hostRemovalLines("h", [])).toEqual(["h has no object of this controller"]);
});
