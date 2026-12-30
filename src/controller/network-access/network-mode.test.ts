import { describe, expect, test } from "bun:test";
import { DEFAULT_GLOBAL_SETTINGS } from "../../shared/global-settings";
import { networkOffer } from "../../shared/project-view";
import { offerAllowlist, selectNetworkMode } from "./network-mode";

describe("network mode", () => {
  test("EGR-45: open needs the selection of a person", () => {
    expect(selectNetworkMode({})).toEqual({ kind: "success", value: "public" });

    expect(selectNetworkMode({ project: { mode: "open", selectedBy: "agent" } })).toEqual({
      kind: "failure",
      reason: "open_not_selected",
      message: "a person must select the network mode open",
    });
    expect(selectNetworkMode({ workspace: { mode: "open", selectedBy: "default" } })).toEqual({
      kind: "failure",
      reason: "open_not_selected",
      message: "a person must select the network mode open",
    });

    expect(selectNetworkMode({ project: { mode: "open", selectedBy: "person" } })).toEqual({
      kind: "success",
      value: "open",
    });
    expect(
      selectNetworkMode({
        workspace: { mode: "public", selectedBy: "person" },
        project: { mode: "open", selectedBy: "person" },
      }),
    ).toEqual({ kind: "success", value: "public" });
  });

  test("EGR-46: the offer has the harness and the registry destinations", () => {
    const destinations = offerAllowlist({
      harnessDomains: ["api.h.example", "pypi.org"],
      registry: "https://npm.shop.example:8443/x",
    });

    expect(destinations.mode).toBe("allowlist");
    expect(destinations.destinations[0]).toBe("api.h.example");
    for (const name of DEFAULT_GLOBAL_SETTINGS.allow) {
      const expected = name === "registry.npmjs.org" ? "npm.shop.example:8443" : name;
      expect(destinations.destinations.filter((entry) => entry === expected)).toHaveLength(1);
      expect(destinations.destinations).toContain(expected);
    }
    expect(destinations.destinations).toHaveLength(
      new Set(
        ["api.h.example", ...DEFAULT_GLOBAL_SETTINGS.allow].map((name) =>
          name === "registry.npmjs.org" ? "npm.shop.example:8443" : name,
        ),
      ).size,
    );
    expect(destinations.destinations).toContain("npm.shop.example:8443");
    expect(destinations.destinations).not.toContain("registry.npmjs.org");

    const offer = networkOffer(destinations.destinations).find(
      (entry) => entry.mode === "allowlist",
    );
    expect(offer?.destinations).toEqual(destinations.destinations);
  });
});
