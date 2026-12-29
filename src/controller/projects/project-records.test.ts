import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Bug } from "../../shared/bug";
import { failure, type Outcome, success } from "../../shared/outcome";
import { ALL_RECORD_KINDS } from "../../shared/records/all-kinds";
import { exampleProject } from "../../testing/record-examples";
import { TestClock } from "../../testing/test-clock";
import { onlyPerson } from "../caller";
import { openStore, type Store } from "../store/store";
import { openProjectRecords, type ProjectInput, type ProjectRecords } from "./project-records";

async function withRecords(run: (records: ProjectRecords) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "manamurl-project-records-"));
  try {
    const opened = await openStore({
      stateDirectory: directory,
      kinds: ALL_RECORD_KINDS,
      clock: new TestClock(1000),
    });
    if (opened.kind !== "success") {
      throw new Bug(`store did not open: ${opened.kind}`);
    }
    const store: Store = opened.value;
    try {
      await run(openProjectRecords(store));
    } finally {
      await store.close();
    }
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("PRJ-7: a change sees the names at the time of its write", async () => {
  await withRecords(async (records) => {
    const make = (names: string[]): Outcome<ProjectInput, string> => {
      if (names.includes("shop")) {
        return failure("name_in_use", "A different project has the name shop.");
      }
      return success(exampleProject({ name: "shop" }));
    };
    const results = await Promise.all([
      records.add("projecta", make),
      records.add("projectb", make),
    ]);
    let successes = 0;
    let refusals = 0;
    let successfulId = "";
    for (const result of results) {
      if (result.kind === "success") {
        successes += 1;
        successfulId = result.value.id;
      } else if (result.kind === "failure") {
        refusals += 1;
        expect(result.reason).toBe("name_in_use");
      }
    }
    expect(successes).toBe(1);
    expect(refusals).toBe(1);
    const listed = records.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(successfulId);
  });
});

test("PRJ-7: a refused change writes nothing", async () => {
  await withRecords(async (records) => {
    const added = await records.add("projecta", () => success(exampleProject({ name: "shop" })));
    expect(added.kind).toBe("success");
    if (added.kind !== "success") {
      return;
    }
    const changed = await records.update("projecta", () => failure("x", "y"));
    expect(changed.kind).toBe("failure");
    if (changed.kind === "failure") {
      expect(changed.reason).toBe("x");
      expect(changed.message).toBe("y");
    }
    const old = records.get("projecta");
    expect(old.found).toBe(true);
    if (old.found) {
      expect(old.item).toEqual(added.value);
    }
    const absent = await records.update("projectz", () => success(exampleProject()));
    expect(absent.kind).toBe("failure");
    if (absent.kind === "failure") {
      expect(absent.reason).toBe("not_found");
    }
  });
});

test("PRJ-19: only a person passes", () => {
  const refused = onlyPerson({ kind: "agent", workspaceId: "aaaaaaaaaa" }, "add a project");
  expect(refused.kind).toBe("failure");
  if (refused.kind === "failure") {
    expect(refused.reason).toBe("person_only");
    expect(refused.message).toBe("Only a person can add a project.");
  }
  expect(onlyPerson({ kind: "person" }, "add a project")).toEqual({
    kind: "success",
    value: true,
  });
});
