import { expect, test } from "bun:test";
import {
  type OwnerPlace,
  readOwnership,
  writeOwnership,
} from "../../src/controller/store/ownership-record";
import { systemIdSource } from "../../src/shared/id-source";
import { OWNER_FILE } from "../../src/shared/ownership";
import { forEachTarget } from "../../src/testing/e2e-target";
import { makeLinkedWorkspace } from "../../src/testing/linked-workspace";
import { testImages } from "../../src/testing/workspace-target";

forEachTarget("ownership", (target) => {
  test("STO-32: the agent cannot change the ownership record", async () => {
    const workspace = await makeLinkedWorkspace(target);
    try {
      const images = await testImages(target);
      const place: OwnerPlace = {
        engine: workspace.engine,
        ids: systemIdSource,
        helperImage: images.helper,
        workspaceId: workspace.workspaceId,
        projectId: `${target.runId}aaaa`,
      };
      const owner = {
        controllerId: target.runId,
        controllerName: "test controller",
        changedAt: 1_700_000_000_000,
      };
      const written = await writeOwnership(place, owner, "absent");
      expect(written.kind).toBe("success");

      const printed = await workspace.exec(["cat", OWNER_FILE]);
      expect(printed.exitCode).toBe(0);
      expect(JSON.parse(printed.stdout)).toEqual({
        version: 1,
        ...owner,
        revision: 1,
      });

      const touch = await workspace.exec(["touch", "/manamurl/owner/x"]);
      expect(touch.exitCode).not.toBe(0);
      const remove = await workspace.exec(["rm", "-f", OWNER_FILE]);
      expect(remove.exitCode).not.toBe(0);
      const overwrite = await workspace.exec(["sh", "-c", `echo changed > ${OWNER_FILE}`]);
      expect(overwrite.exitCode).not.toBe(0);

      const after = await readOwnership(place);
      expect(after.kind).toBe("success");
      if (after.kind === "success") {
        expect(after.value.found).toBe(true);
        if (after.value.found) {
          expect(after.value.item).toEqual({
            version: 1,
            ...owner,
            revision: 1,
          });
        }
      }
    } finally {
      await workspace.cleanup();
    }
  });
});
