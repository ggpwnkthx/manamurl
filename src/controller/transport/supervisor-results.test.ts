import { expect, test } from "bun:test";
import { Bug } from "../../shared/bug";
import { LINK_CATALOG } from "../../shared/link/catalog";
import { encodeFrame } from "../../shared/link/frames";
import { realEnvironment } from "../../testing/isolation";
import { makeLinkPair } from "../../testing/link-pair";
import { TestClock } from "../../testing/test-clock";
import {
  defaultScript,
  type ScriptedAnswer,
  startTestSupervisor,
} from "../../testing/test-supervisor";
import { openHostStream } from "./host-command";
import { requestSupervisorReport } from "./supervisor-report";
import { type LinkStatus, requestRead, WorkspaceLink } from "./workspace-link";

function openSupervisorLink(
  argv: readonly string[],
): Promise<{ link: WorkspaceLink; clock: TestClock }> {
  const clock = new TestClock(0);
  let resolveOpened: (status: LinkStatus) => void = () => {};
  const opened = new Promise<LinkStatus>((resolve) => {
    resolveOpened = resolve;
  });
  const link = new WorkspaceLink({
    open: () => openHostStream({ kind: "local", env: realEnvironment }, argv),
    clock,
    onStatus(status) {
      if (status.state === "open" || status.state === "refused" || status.state === "down") {
        resolveOpened(status);
      }
    },
  });
  link.start();
  return opened.then((status) => {
    if (status.state !== "open") {
      link.close();
      throw new Bug(`the test link did not open: ${status.cause ?? status.state}`);
    }
    return { link, clock };
  });
}

function firstTenBytesOfAnswerFrame(): string {
  const payload = new TextEncoder().encode('{"t":"res","id":2,"ok":true}');
  const encoded = encodeFrame({ kind: 0, channel: 0, payload });
  if (encoded.kind !== "success") {
    throw new Bug(`the answer frame could not be encoded: ${encoded.message}`);
  }
  return Array.from(encoded.value.slice(0, 10), (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

test("ENG-1: a call to a supervisor has three results", async () => {
  const pair = await makeLinkPair();
  try {
    const ok = await requestRead(pair.link, "supervisor.log", {}, 1);
    expect(ok.kind).toBe("success");

    const refused = await requestRead(pair.link, "term.read", { terminal: "absent" }, 1);
    expect(refused.kind).toBe("failure");

    pair.filter((frame, to) => (to === "controller" ? undefined : frame));
    const pending = requestRead(pair.link, "supervisor.log", {}, 1);
    const limit = LINK_CATALOG["supervisor.log"]?.seconds;
    if (typeof limit !== "number") {
      throw new Bug("supervisor.log has no time limit in the catalog");
    }
    pair.clock.advance(limit * 1000);
    const silent = await pending;
    expect(silent.kind).toBe("unknown");
    if (silent.kind === "unknown") {
      expect(silent.cause).toBe("timeout");
    }
  } finally {
    await pair.stop();
  }
});

test("ENG-35: a supervisor without a readable answer is not known", async () => {
  const answers: Array<{ label: string; answer: ScriptedAnswer }> = [
    { label: "silent", answer: { silent: true } },
    { label: "not a kernel status", answer: { ok: "text" } },
    { label: "partial frame", answer: { raw: firstTenBytesOfAnswerFrame() } },
  ];
  for (const { label, answer } of answers) {
    const supervisor = await startTestSupervisor(
      defaultScript({ answers: { "supervisor.report": [answer] } }),
    );
    try {
      const { link, clock } = await openSupervisorLink(supervisor.argv);
      try {
        const pending = requestSupervisorReport(link);
        if (label !== "not a kernel status") {
          clock.advance(10_000);
        }
        const result = await pending;
        expect(result.kind).toBe("unknown");
      } finally {
        link.close();
      }
    } finally {
      await supervisor.stop();
    }
  }
});
