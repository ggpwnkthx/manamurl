import { assertNever } from "../../shared/bug";
import { type Outcome, success } from "../../shared/outcome";
import { buildTrees } from "./build-trees";
import { runSafeGit } from "./safe-git";

async function commitTree(
  repository: string,
  tree: string,
  parents: string[],
  message: string,
): Promise<Outcome<string, "git_failed">> {
  const args = ["commit-tree", tree];
  for (const parent of parents) {
    args.push("-p", parent);
  }
  args.push("-m", message);
  const result = await runSafeGit(args, { cwd: repository });
  switch (result.kind) {
    case "success":
      return success(new TextDecoder().decode(result.value.stdout).trim());
    case "failure":
      return result;
    case "unknown":
      return result;
    default:
      return assertNever(result);
  }
}

export async function takeCheckpoint(
  repository: string,
): Promise<Outcome<{ commit: string }, "git_failed">> {
  const treesResult = await buildTrees(repository);
  if (treesResult.kind !== "success") {
    return treesResult;
  }
  const trees = treesResult.value;
  const first = await commitTree(
    repository,
    trees.indexTree,
    trees.head === null ? [] : [trees.head],
    "",
  );
  if (first.kind !== "success") {
    return first;
  }
  const parents = trees.head === null ? [first.value] : [trees.head, first.value];
  const second = await commitTree(repository, trees.workTree, parents, "");
  if (second.kind !== "success") {
    return second;
  }
  return success({ commit: second.value });
}
