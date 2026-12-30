import { expect, test } from "bun:test";
import { forEachTarget } from "../../src/testing/e2e-target";
import { runProgram } from "../../src/testing/run-program";
import { testImages } from "../../src/testing/workspace-target";

forEachTarget("container program", (target) => {
  test("the two images have the program", async () => {
    const images = await testImages(target);
    for (const image of [images.helper, images.workspace]) {
      const result = await runProgram([
        target.engine.program,
        "run",
        "--rm",
        "--entrypoint",
        "/opt/manamurl/bin/manamurl",
        image,
        "nothing",
      ]);
      if (result.kind !== "success") {
        throw new Error(result.message);
      }
      expect(result.value.exitCode).toBe(2);
      expect(result.value.stderr).toBe("manamurl: unknown command\n");
    }
  });
});
