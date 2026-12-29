import { expect, test } from "bun:test";
import { type HostView, hostLines } from "./host-view";
import { known, notKnown } from "./known";

function baseView(overrides: Partial<HostView> = {}): HostView {
  return {
    id: "local",
    name: "build",
    state: "online",
    engine: known("podman 5.4.0", 1000),
    containerCount: known(0, 1000),
    warnings: [],
    ...overrides,
  };
}

test("ENG-28: the containers of an online host can be not known", () => {
  const view = baseView({ containerCount: notKnown("Time limit"), warnings: [] });
  const lines = hostLines(view, 13000);
  expect(lines).toContain("containers: not known: Time limit");
  expect(
    lines.filter((line) => line === "The containers on build are not known: Time limit."),
  ).toHaveLength(1);
  expect(view.warnings).toEqual([]);
  expect(hostLines(view, 13000)).toEqual(lines);
});

test("ENG-30: a load that is not known shows no zero and no empty text", () => {
  const view = baseView({
    load: {
      processorLoad: notKnown("Time limit"),
      freeMemoryBytes: notKnown("Time limit"),
      freeVolumeBytes: notKnown("Time limit"),
      startsInProgress: 0,
      failedStarts: 0,
    },
  });
  const lines = hostLines(view, 13000);
  const unknownLines = lines.filter((line) => line.includes("not known:"));
  expect(unknownLines).toHaveLength(3);
  for (const line of unknownLines) {
    expect(line).toMatch(/^[^0-9]*not known: [^0-9]*$/);
  }
  expect(lines).toContain("starts in progress: 0");
});

test("HST-42: each load value has the time of its read", () => {
  const view = baseView({
    load: {
      processorLoad: known(0.5, 1000),
      freeMemoryBytes: known(1024, 1000),
      freeVolumeBytes: known(2048, 1000),
      startsInProgress: 0,
      failedStarts: 0,
    },
  });
  const lines = hostLines(view, 13000);
  const aged = lines.filter((line) => line.includes("(read 12 s ago)"));
  expect(aged).toHaveLength(3);

  const offline = baseView({ state: "offline", lastGoodCheck: 1767225600000 });
  expect(hostLines(offline, 13000)).toContain("last good check: 2026-01-01T00:00:00.000Z");
  expect(hostLines(baseView({ state: "offline" }), 13000)).toContain("no good check yet");
});
