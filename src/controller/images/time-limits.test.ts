import { expect, test } from "bun:test";
import { type FakeEngine, makeFakeEngine } from "../../testing/fake-engine/fake-engine";
import { TestClock } from "../../testing/test-clock";
import type { EngineAccess } from "../engine-results/engine";
import { buildImage } from "./build";
import { pullImage } from "./pull";

async function waitForArgv(fake: FakeEngine, name: string): Promise<boolean> {
  for (let attempt = 0; attempt < 500; attempt++) {
    const found = fake.calls().some((entry) => entry.argv.includes(name));
    if (found) {
      return true;
    }
    await Bun.sleep(10);
  }
  return false;
}

function makeEngine(fake: FakeEngine, clock: TestClock): EngineAccess {
  return {
    kind: "podman",
    program: fake.program,
    route: { kind: "local" },
    clock,
  };
}

test("IMG-25: a build stops after 45 minutes", async () => {
  const fake = await makeFakeEngine("podman");
  try {
    fake.setRules([
      {
        match: ["image", "inspect"],
        answer: { stderr: "Error: x: image not known\n", exitCode: 125 },
      },
      { match: ["build"], answer: { hang: true } },
    ]);
    const clock = new TestClock(0);
    const engine = makeEngine(fake, clock);
    let settled = false;
    const resultPromise = buildImage(
      engine,
      "manamurl-base:t",
      { type: "base", files: [], args: {}, labels: {} },
      {},
    ).then((result) => {
      settled = true;
      return result;
    });

    const sawBuild = await waitForArgv(fake, "build");
    expect(sawBuild).toBe(true);

    clock.advance(2699999);
    await Bun.sleep(50);
    expect(settled).toBe(false);

    clock.advance(1);
    const result = await resultPromise;
    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("timeout");
    }
    const calls = fake.calls();
    const last = calls[calls.length - 1];
    expect(last?.argv.slice(0, 2)).toEqual(["image", "inspect"]);
  } finally {
    fake.remove();
  }
});

test("IMG-26: a download stops after 30 minutes", async () => {
  const fake = await makeFakeEngine("podman");
  try {
    fake.setRules([
      {
        match: ["image", "inspect"],
        answer: { stderr: "Error: x: image not known\n", exitCode: 125 },
      },
      { match: ["pull"], answer: { hang: true } },
    ]);
    const clock = new TestClock(0);
    const engine = makeEngine(fake, clock);
    const reference = `docker.io/a/b@sha256:${"1".repeat(64)}`;
    let settled = false;
    const resultPromise = pullImage(engine, reference, {}).then((result) => {
      settled = true;
      return result;
    });

    const sawPull = await waitForArgv(fake, "pull");
    expect(sawPull).toBe(true);

    clock.advance(1799999);
    await Bun.sleep(50);
    expect(settled).toBe(false);

    clock.advance(1);
    const result = await resultPromise;
    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.cause).toBe("timeout");
    }
  } finally {
    fake.remove();
  }
});

test("IMG-26: a download that is not necessary is not sent", async () => {
  const fake = await makeFakeEngine("podman");
  try {
    const reference = `docker.io/a/b@sha256:${"1".repeat(64)}`;
    const clock = new TestClock(0);
    const engine = makeEngine(fake, clock);

    fake.setRules([
      {
        match: ["image", "inspect"],
        answer: {
          stdout: '[{"Id":"sha256:1","RepoTags":["docker.io/a/b:1"],"Config":{"Labels":{}}}]',
          exitCode: 0,
        },
      },
    ]);
    const present = await pullImage(engine, reference, {});
    expect(present.kind).toBe("success");
    expect(fake.calls().some((entry) => entry.argv.includes("pull"))).toBe(false);

    fake.setRules([{ match: ["image", "inspect"], answer: { stderr: "xyz", exitCode: 125 } }]);
    const unreadable = await pullImage(engine, reference, {});
    expect(unreadable.kind).toBe("unknown");
    if (unreadable.kind === "unknown") {
      expect(unreadable.cause).toBe("error_text_not_known");
    }
    expect(fake.calls().some((entry) => entry.argv.includes("pull"))).toBe(false);
  } finally {
    fake.remove();
  }
});
