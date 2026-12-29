import { describe, expect, test } from "bun:test";
import { runProgram } from "../testing/run-program";
import { setupCommandStart, setupResultText } from "./setup-command";

describe("setup command", () => {
  test("PRJ-20: the setup command runs with bash in its own terminal", async () => {
    const start = setupCommandStart("echo $BASH_VERSION");
    const result = await runProgram(start.argv);
    if (result.kind !== "success") {
      throw new Error(`The background command did not end: ${result.message}`);
    }
    expect(result.value.exitCode).toBe(0);
    expect(result.value.stdout.trim()).toMatch(/^\d/);
    expect(start.directory).toBe("/workspace");
    expect(start.terminal).toBe("setup");
  });

  test("PRJ-21: a failed setup command is told to the person and the agent", () => {
    const failed = setupResultText(3);
    expect(failed.found).toBe(true);
    if (!failed.found) {
      throw new Error("The failed setup command gave no text.");
    }
    expect(failed.item.person).toBe(
      'The setup command ended with exit code 3. Its output is in the terminal "setup".',
    );
    expect(failed.item.agent).toBe(
      'The setup command of this project ended with exit code 3. The preparation of the workspace is not complete. Read the terminal "setup".',
    );
    expect(setupResultText(0)).toEqual({ found: false });
  });
});
