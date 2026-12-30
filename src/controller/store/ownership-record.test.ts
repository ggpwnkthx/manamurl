import { expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { systemIdSource } from "../../shared/id-source";
import { ABSENT, success } from "../../shared/outcome";
import { makeOwnerDirectory } from "../../testing/owner-directory";
import type { HostEngine } from "../containers/host-engine";
import { workspaceNames } from "../data-model/object-names";
import { type OwnerPlace, readOwnership, writeOwnership } from "./ownership-record";

function placeFor(engine: Awaited<ReturnType<typeof makeOwnerDirectory>>["engine"]): OwnerPlace {
  return {
    engine,
    ids: systemIdSource,
    helperImage: "localhost/manamurl-test:helper",
    workspaceId: "aaaaaa",
    projectId: "bbbbbb",
  };
}

test("STO-31: a write with an old revision is refused", async () => {
  const made = await makeOwnerDirectory();
  try {
    const place = placeFor(made.engine);
    const owner = { controllerId: "controller-one", controllerName: "first", changedAt: 100 };
    const first = await writeOwnership(place, owner, "absent");
    expect(first.kind).toBe("success");
    if (first.kind === "success") {
      expect(first.value.revision).toBe(1);
    }
    const path = join(made.directory, "owner.json");
    const before = readFileSync(path);
    const second = await writeOwnership(place, owner, "absent");
    expect(second.kind).toBe("failure");
    if (second.kind === "failure") {
      expect(second.reason).toBe("changed");
      expect(second.message).toBe("The ownership record changed.");
    }
    expect(readFileSync(path).equals(before)).toBe(true);
  } finally {
    await made.remove();
  }
});

test("STO-31: a damaged record is not known", async () => {
  const made = await makeOwnerDirectory();
  const empty = await makeOwnerDirectory();
  try {
    writeFileSync(join(made.directory, "owner.json"), "{");
    await made.engine.change(["volume", "create", workspaceNames("aaaaaa").ownerVolume]);
    const damaged = await readOwnership(placeFor(made.engine));
    expect(damaged.kind).toBe("unknown");
    if (damaged.kind === "unknown") {
      expect(damaged.cause).toBe("bad_answer");
      expect(damaged.message).toBe("ownership record");
    }
    const absent = await readOwnership(placeFor(empty.engine));
    expect(absent.kind).toBe("success");
    if (absent.kind === "success") {
      expect(absent.value.found).toBe(false);
    }
  } finally {
    await made.remove();
    await empty.remove();
  }
});

test("STO-31: a value with shell characters stays data", async () => {
  const made = await makeOwnerDirectory();
  try {
    const place = placeFor(made.engine);
    const controllerName = "a'; touch x; $(id)";
    const written = await writeOwnership(
      place,
      { controllerId: "controller-one", controllerName, changedAt: 200 },
      "absent",
    );
    expect(written.kind).toBe("success");
    const read = await readOwnership(place);
    expect(read.kind).toBe("success");
    if (read.kind === "success" && read.value.found) {
      expect(read.value.item.controllerName).toBe(controllerName);
    }
    expect(existsSync(join(made.directory, "x"))).toBe(false);
  } finally {
    await made.remove();
  }
});

test("STO-31: a read makes no owner volume", async () => {
  const made = await makeOwnerDirectory();
  try {
    const calls: string[][] = [];
    const engine: HostEngine = {
      ...made.engine,
      async change(args, stdin) {
        calls.push(args);
        return await made.engine.change(args, stdin);
      },
      async run(args, stdin) {
        calls.push(args);
        return await made.engine.run(args, stdin);
      },
      async inspect(kind, name) {
        calls.push(["inspect", kind, name]);
        if (kind === "volume") {
          return success(ABSENT);
        }
        return await made.engine.inspect(kind, name);
      },
    };
    const read = await readOwnership(placeFor(engine));
    expect(read).toEqual(success(ABSENT));
    expect(calls.filter((call) => call[0] === "create" || call[0] === "run")).toEqual([]);
  } finally {
    await made.remove();
  }
});
