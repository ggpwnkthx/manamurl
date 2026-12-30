import { expect, test } from "bun:test";
import { constants } from "node:fs";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openInside } from "./workspace-path";

test("LNK-35: a path that leads out of the roots is refused", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-workspace-path-"));
  try {
    const rootA = join(parent, "workspace");
    const rootB = join(parent, "agent");
    const other = `${rootA}-other`;
    await mkdir(rootA);
    await mkdir(rootB);
    await mkdir(other);
    const fileA = join(rootA, "a.txt");
    const fileB = join(rootB, "b.txt");
    await writeFile(fileA, "a");
    await writeFile(fileB, "b");
    await writeFile(join(other, "a"), "other");
    await writeFile(join(parent, "x"), "x");
    await symlink("/etc/hostname", join(rootA, "hostname-link"));
    await symlink("/etc", join(rootA, "etc-link"));

    const outsidePaths = [
      join(rootA, "hostname-link"),
      join(rootA, "etc-link", "hostname"),
      join(rootA, "..", "x"),
      join(other, "a"),
    ];
    for (const path of outsidePaths) {
      const result = await openInside([rootA, rootB], path, constants.O_RDONLY);
      expect(result.kind).toBe("failure");
      if (result.kind === "failure") {
        expect(result.reason).toBe("outside");
      }
    }

    for (const path of [fileA, fileB]) {
      const result = await openInside([rootA, rootB], path, constants.O_RDONLY);
      expect(result.kind).toBe("success");
      if (result.kind === "success") {
        await result.value.handle.close();
      }
    }
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});

test("LNK-35: a link that stays inside a root gives its file", async () => {
  const parent = await mkdtemp(join(tmpdir(), "manamurl-workspace-path-"));
  try {
    const rootA = join(parent, "workspace");
    const rootB = join(parent, "agent");
    await mkdir(rootA);
    await mkdir(rootB);
    const target = join(rootB, "target.txt");
    await writeFile(target, "inside");
    const link = join(rootA, "link");
    await symlink(target, link);

    const result = await openInside([rootA, rootB], link, constants.O_RDONLY);
    expect(result.kind).toBe("success");
    if (result.kind === "success") {
      try {
        expect(result.value.realPath).toBe(await realpath(target));
      } finally {
        await result.value.handle.close();
      }
    }
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
