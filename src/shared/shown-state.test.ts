import { expect, test } from "bun:test";
import { known, notKnown } from "./known";
import { type ShownStateInput, type StoredState, shownState } from "./shown-state";

function baseInput(): ShownStateInput {
  return {
    stored: "running",
    adopted: false,
    main: known("running", 4000),
    mainReadAt: 4000,
    link: "open",
    linkCause: null,
    networkFault: null,
  };
}

test("LFC-8: a link that is down gives unreachable", () => {
  const result = shownState({
    ...baseInput(),
    stored: "running",
    main: known("running", 4000),
    link: "down",
    linkCause: "x",
  });
  expect(result.state).toBe("unreachable");
  expect(result.cause).toBe("x");
});

test("LFC-9: unreachable has the stored state, the cause and the time", () => {
  const unreachable = shownState({
    ...baseInput(),
    stored: "running",
    main: notKnown("time limit"),
    mainReadAt: 5000,
  });
  expect(unreachable.stored).toBe("running");
  expect(unreachable.cause).toBe("time limit");
  expect(unreachable.lastAnswerAt).toBe(5000);

  const storedStates: readonly StoredState[] = [
    "creating",
    "running",
    "stopping",
    "stopped",
    "error",
    "removing",
  ];
  const mainStates = ["running", "stopped", "absent"] as const;
  for (const stored of storedStates) {
    for (const main of mainStates) {
      const result = shownState({
        ...baseInput(),
        stored,
        adopted: false,
        main: known(main, 4000),
        link: "open",
        linkCause: null,
      });
      expect(result.state).toBe(stored);
      expect(result.stored).toBe(stored);
      expect(result.cause).toBeNull();
    }
  }
});

test("LFC-52: an adopted workspace shows its container", () => {
  const running = shownState({
    ...baseInput(),
    stored: "running",
    adopted: true,
    main: known("running", 4000),
    link: "down",
    linkCause: "x",
  });
  expect(running.state).toBe("running");
  expect(running.adopted).toBe(true);

  const unknown = shownState({
    ...baseInput(),
    stored: "running",
    adopted: true,
    main: notKnown("time limit"),
    link: "down",
    linkCause: "x",
  });
  expect(unknown.state).toBe("unreachable");
});

test("LFC-55: a network fault is separate", () => {
  const result = shownState({
    ...baseInput(),
    stored: "running",
    main: known("running", 4000),
    link: "open",
    networkFault: { cause: "no route" },
  });
  expect(result.state).toBe("running");
  expect(result.networkFault).toEqual({ cause: "no route" });
});
