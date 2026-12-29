import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { systemClock } from "../../shared/clock";
import { makeGitRepository } from "../../testing/git-repository";
import { checkDirectory, parseSource } from "./source-address";

test("PRJ-1: a text that is not a source address is refused", () => {
  const invalid = [
    "ext::sh -c id",
    "-u",
    "shop",
    "file://x",
    "./shop",
    "ssh://-oProxyCommand=x/y",
    "",
  ];
  for (const text of invalid) {
    const result = parseSource(text);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("source_not_valid");
      expect(result.message).toBe(
        "The source address must be a git address or the absolute path of a directory.",
      );
    }
  }
});

test("PRJ-1: each permitted form is accepted", () => {
  expect(parseSource("/srv/shop")).toEqual({
    kind: "success",
    value: { kind: "directory", path: "/srv/shop" },
  });
  const addresses = [
    "https://git.example/shop.git",
    "ssh://git@git.example/shop.git",
    "git://git.example/shop",
    "git@git.example:shop/shop.git",
  ];
  for (const address of addresses) {
    expect(parseSource(address)).toEqual({
      kind: "success",
      value: { kind: "git", address },
    });
  }
});

test("PRJ-2: an address with a login is refused", () => {
  for (const text of ["https://a:b@git.example/x.git", "https://token@git.example/x.git"]) {
    const result = parseSource(text);
    expect(result.kind).toBe("failure");
    if (result.kind === "failure") {
      expect(result.reason).toBe("source_has_login");
      expect(result.message).toContain("https://git.example");
      expect(result.message).not.toContain("a:b");
      expect(result.message).not.toContain("token");
    }
  }
});

test("PRJ-3: a directory without a repository is refused", async () => {
  const base = await mkdtemp(join(tmpdir(), "manamurl-source-address-"));
  const repository = await makeGitRepository({ "readme.txt": "hello" });
  try {
    const empty = join(base, "empty");
    await mkdir(empty);
    const emptyResult = await checkDirectory(systemClock, empty);
    expect(emptyResult.kind).toBe("failure");
    if (emptyResult.kind === "failure") {
      expect(emptyResult.reason).toBe("no_repository");
    }

    const missingResult = await checkDirectory(systemClock, join(base, "missing"));
    expect(missingResult.kind).toBe("failure");
    if (missingResult.kind === "failure") {
      expect(missingResult.reason).toBe("no_directory");
    }

    expect(repository.kind).toBe("success");
    if (repository.kind === "success") {
      const sub = join(repository.value.path, "sub");
      await mkdir(sub);
      const subResult = await checkDirectory(systemClock, sub);
      expect(subResult.kind).toBe("failure");
      if (subResult.kind === "failure") {
        expect(subResult.reason).toBe("no_repository");
        expect(subResult.message).toContain(repository.value.path);
      }

      expect(await checkDirectory(systemClock, repository.value.path)).toEqual({
        kind: "success",
        value: true,
      });
    }
  } finally {
    await rm(base, { recursive: true, force: true });
    if (repository.kind === "success") {
      await rm(repository.value.path, { recursive: true, force: true });
    }
  }
});
