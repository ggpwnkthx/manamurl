import { expect, test } from "bun:test";
import { systemClock } from "../../shared/clock";
import { failure, unknown } from "../../shared/outcome";
import { realEnvironment } from "../../testing/isolation";
import { TestClock } from "../../testing/test-clock";
import {
  defaultScript,
  type ScriptedAnswer,
  startTestSupervisor,
  type TestSupervisor,
} from "../../testing/test-supervisor";
import { openHostStream } from "./host-command";
import { typeIntoTerminal } from "./terminal-input";
import { WorkspaceLink } from "./workspace-link";

const INPUT = { terminal: "shell-1", generation: 1, text: "echo hi\n", submit: true };
const UNKNOWN_MESSAGE = "It is not known if the terminal got the input. Look at the terminal.";

async function waitForRequest(supervisor: TestSupervisor, method: string): Promise<void> {
  const deadline = systemClock.now() + 5000;
  for (;;) {
    const received = await supervisor.received();
    if (received.some((entry) => entry.method === method)) {
      return;
    }
    if (systemClock.now() >= deadline) {
      throw new Error(`the test supervisor did not receive ${method}`);
    }
    await new Promise<void>((resolve) => {
      systemClock.after(5, () => resolve());
    });
  }
}

function startLink(
  supervisor: TestSupervisor,
  clock: TestClock,
): {
  link: WorkspaceLink;
  opened: Promise<void>;
} {
  let markOpen: () => void = () => {};
  const opened = new Promise<void>((resolve) => {
    markOpen = resolve;
  });
  const link = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: { ...realEnvironment } }, supervisor.argv),
    clock,
    onStatus: (status) => {
      if (status.state === "open") {
        markOpen();
      }
    },
  });
  link.start();
  return { link, opened };
}

test("LNK-21: input without an answer is not sent again", async () => {
  const supervisor = await startTestSupervisor(
    defaultScript({ answers: { "term.type": [{ silent: true }] } }),
  );
  const clock = new TestClock(0);
  const first = startLink(supervisor, clock);
  let second: WorkspaceLink | undefined;
  try {
    await first.opened;
    const pending = typeIntoTerminal(first.link, INPUT);
    await waitForRequest(supervisor, "term.type");
    clock.advance(60000);
    const result = await pending;
    expect(result).toEqual(unknown("timeout", UNKNOWN_MESSAGE));

    const secondLink = startLink(supervisor, new TestClock(0));
    second = secondLink.link;
    await secondLink.opened;

    const typed = (await supervisor.received()).filter((entry) => entry.method === "term.type");
    expect(typed).toHaveLength(1);
  } finally {
    first.link.close();
    second?.close();
    await supervisor.stop();
  }
});

test("LNK-22: an answer without its field is not known", async () => {
  const supervisor = await startTestSupervisor(
    defaultScript({ answers: { "term.type": [{ ok: { submitted: true } }] } }),
  );
  try {
    const clock = new TestClock(0);
    const started = startLink(supervisor, clock);
    try {
      await started.opened;
      const result = await typeIntoTerminal(started.link, INPUT);
      expect(result).toEqual(unknown("bad_answer", UNKNOWN_MESSAGE));
    } finally {
      started.link.close();
    }
  } finally {
    await supervisor.stop();
  }
});

test("LNK-21: an error response is a refusal", async () => {
  const answers: Record<string, ScriptedAnswer[]> = {
    "term.type": [{ error: "absent: shell-1" }],
  };
  const supervisor = await startTestSupervisor(defaultScript({ answers }));
  try {
    const clock = new TestClock(0);
    const started = startLink(supervisor, clock);
    try {
      await started.opened;
      const result = await typeIntoTerminal(started.link, INPUT);
      expect(result).toEqual(failure("refused", "absent: shell-1"));
    } finally {
      started.link.close();
    }
  } finally {
    await supervisor.stop();
  }
});
