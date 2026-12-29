import { expect, test } from "bun:test";
import { directoryLines, networkOffer, OPEN_NETWORK_TEXT, publishWarning } from "./project-view";

test("GIT-51 GIT-52: the lines name each branch and the agents", () => {
  expect(directoryLines(["main", "dev", "x"])).toEqual([
    "main",
    "dev",
    "x",
    "Each agent of this project can read all these branches, also those that you never published.",
  ]);
});

test("PRJ-51: the offer has the allowlist with its destinations", () => {
  const offers = networkOffer(["a.example", "pypi.org"]);
  expect(offers).toHaveLength(2);
  expect(offers[0]).toEqual({
    mode: "public",
    text: "Agents reach the internet, but not the network of the host.",
    destinations: [],
    selected: true,
  });
  expect(offers[1]).toEqual({
    mode: "allowlist",
    text: "Agents reach only these names.",
    destinations: ["a.example", "pypi.org"],
    selected: false,
  });
  expect(OPEN_NETWORK_TEXT).toBe("Agents then also reach the network of the host.");
});

test("PRJ-63: the setting allow has its warning", () => {
  expect(publishWarning("allow")).toEqual({
    found: true,
    item: "Agents of this project then publish without a further approval.",
  });
  expect(publishWarning("ask")).toEqual({ found: false });
  expect(publishWarning("deny")).toEqual({ found: false });
});
